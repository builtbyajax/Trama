import { expect, test, type APIRequestContext } from "@playwright/test";
import type { Goal, Project, Snapshot, Task } from "../src/lib/types";

async function command<T>(
  request: APIRequestContext,
  command: string,
  args = {},
) {
  const response = await request.post("/api/command", {
    data: { command, args },
  });
  expect(response.ok()).toBeTruthy();
  const body = await response.json();
  expect(body.error).toBeUndefined();
  return body.result as T;
}

test("overview shows real workspace activity and filters projects and periods", async ({
  page,
  request,
}) => {
  await command(request, "create_workspace", { name: "Overview workspace" });
  const main = await command<Project>(request, "save_project", {
    name: "Overview project",
  });
  const other = await command<Project>(request, "save_project", {
    name: "Other overview project",
  });
  const goal = await command<Goal>(request, "save_goal", {
    projectId: main.id,
    name: "Ship the first version",
  });
  const categories = (await command<Snapshot>(request, "load_snapshot"))
    .categories;
  const addTask = (
    projectId: string,
    title: string,
    assignee: Task["assignee"],
    goalId: string | null = null,
  ) =>
    command<Task>(request, "save_task", {
      input: {
        projectId,
        title,
        assignee,
        goalId,
        status: "todo",
        category: categories.find(
          (category) => category.projectId === projectId,
        )!.name,
      },
    });
  const working = await addTask(main.id, "Check the release", "agent", goal.id);
  const delivery = await addTask(
    main.id,
    "Publish release notes",
    "user",
    goal.id,
  );
  await addTask(other.id, "Queue the follow-up", "agent");
  await command(request, "move_task", {
    taskId: working.id,
    projectId: main.id,
    status: "inProgress",
  });
  await command(request, "move_task", {
    taskId: delivery.id,
    projectId: main.id,
    status: "done",
  });

  const closedGoal = await command<Goal>(request, "save_goal", {
    projectId: main.id,
    name: "Prepare release notes",
  });
  await command(request, "complete_goal", {
    projectId: main.id,
    goalId: closedGoal.id,
    completed: true,
  });
  expect(
    await command(request, "handoff_events", {
      since: Date.now() / 1000 + 3600,
    }),
  ).toEqual([]);

  await page.addInitScript(() => {
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (frames, options) {
      const transform = Array.isArray(frames)
        ? frames[0]?.transform
        : undefined;
      if (this.closest(".dashboard-tile")) {
        const root = document.documentElement;
        if (transform === "translateY(100%)") root.dataset.tileRoll = "up";
        if (transform === "translateY(-100%)") root.dataset.tileRoll = "down";
      }
      return animate.call(this, frames, options);
    };
    document.addEventListener("animationstart", (event) => {
      if (
        event.animationName === "rolling-count-entry" &&
        event.target instanceof Element &&
        event.target.closest(".dashboard-tile")
      )
        document.documentElement.dataset.tileRoll = "up";
    });
    document.addEventListener("transitionrun", (event) => {
      if (!(event.target instanceof Element)) return;
      if (
        event.propertyName === "background-color" &&
        event.target.matches("button.dashboard-tile")
      ) {
        document.documentElement.dataset.tileColor = "transitioned";
      }
      if (
        event.target.matches(
          ".dashboard-meter i, .dashboard-strip > span, .dashboard-progress i",
        )
      ) {
        const data = document.documentElement.dataset;
        if (
          event.propertyName === "width" ||
          event.propertyName === "transform"
        )
          data.graphResized = "true";
        if (event.propertyName === "clip-path") {
          if (event.target.matches(".dashboard-meter i"))
            data.agentFill = "transitioned";
          if (event.target.matches(".dashboard-strip > span"))
            data.projectFill = "transitioned";
          if (event.target.matches(".dashboard-progress i"))
            data.goalFill = "transitioned";
        }
      }
    });
  });
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Navigation", exact: true })
    .getByRole("button", { name: "Overview", exact: true })
    .click();
  const dashboard = page.locator(".overview-dashboard");
  const summary = dashboard.getByRole("region", { name: "Workspace summary" });
  const calendar = dashboard.getByRole("group", { name: "Daily activity" });
  const filters = page.getByRole("group", { name: "Overview filters" });

  await expect(calendar.getByRole("button")).toHaveCount(40);
  await expect(calendar.locator('[aria-current="date"]')).toHaveText("3");
  await expect(page.locator("html")).toHaveAttribute("data-tile-roll", "up");
  await expect(page.locator("html")).toHaveAttribute(
    "data-tile-color",
    "transitioned",
  );
  for (const name of ["agent", "project", "goal"]) {
    await expect(page.locator("html")).toHaveAttribute(
      "data-" + name + "-fill",
      "transitioned",
    );
  }
  await expect(
    summary.getByRole("button", { name: /^2 Open tasks/ }),
  ).toBeVisible();
  await expect(
    summary.getByRole("button", { name: /^1 Tasks delivered/ }),
  ).toBeVisible();
  await expect(
    dashboard.getByRole("button", {
      name: /Ship the first version.*1 of 2 tasks delivered/,
    }),
  ).toBeVisible();
  await calendar.locator('[aria-current="date"]').click();
  await expect(page.getByRole("dialog")).toContainText("Publish release notes");
  await expect(page.getByRole("dialog")).toContainText("Check the release");
  await expect(page.getByRole("dialog")).toContainText("Prepare release notes");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await filters.getByRole("button", { name: "Project", exact: true }).click();
  await page
    .getByRole("menuitemradio", { name: "Other overview project", exact: true })
    .click();
  await expect(
    summary.getByRole("button", { name: /^1 Open tasks/ }),
  ).toBeVisible();
  await expect(
    summary.getByRole("button", { name: /^0 Tasks delivered/ }),
  ).toBeVisible();
  await expect(calendar.locator('[aria-current="date"]')).toHaveText("0");
  await expect(page.locator("html")).toHaveAttribute("data-tile-roll", "down");
  await filters
    .getByRole("combobox", { name: "Activity and delivery period" })
    .click();
  await page.getByRole("option", { name: "Last 7 days" }).click();
  await expect(calendar.getByRole("button")).toHaveCount(7);
  await dashboard.getByRole("button", { name: /^1 in queue/ }).click();
  await expect(page.getByRole("dialog")).toContainText("Queue the follow-up");
  await page.keyboard.press("Escape");
  await expect(page.locator("html")).not.toHaveAttribute(
    "data-graph-resized",
    "true",
  );
  const panelColors = await dashboard
    .locator(".dashboard-panel, .dashboard-metrics")
    .evaluateAll((panels) =>
      panels.map((panel) => getComputedStyle(panel).backgroundColor),
    );
  await page
    .getByRole("navigation", { name: "Navigation", exact: true })
    .getByRole("button", { name: "Archive", exact: true })
    .click();
  await page
    .getByRole("radiogroup", { name: "Group by" })
    .getByRole("radio", { name: "Project", exact: true })
    .click();
  const archiveCard = page.locator(".archive-project").first();
  await expect(archiveCard).toBeVisible();
  await expect
    .poll(() =>
      archiveCard.evaluate((card) => getComputedStyle(card).backgroundColor),
    )
    .toBe(panelColors[0]);
  expect(new Set(panelColors).size).toBe(1);
});
