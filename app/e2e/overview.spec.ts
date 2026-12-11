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
      if (
        this.matches(".overview-dashboard > *") &&
        Array.isArray(frames) &&
        typeof options === "object"
      ) {
        const data = document.documentElement.dataset;
        data.overviewReveal =
          (data.overviewReveal ?? "") +
          `|${frames[0].opacity},${frames[0].translate},${options.duration},${options.delay}`;
      }
      return animate.call(this, frames, options);
    };
    document.addEventListener("animationstart", (event) => {
      if (
        event.animationName !== "rolling-count" ||
        !(event.target instanceof Element)
      )
        return;
      const target = event.target;
      const data = document.documentElement.dataset;
      const entering = target.hasAttribute("data-entry");
      if (target.closest('.dashboard-tile[aria-current="date"]'))
        data.tileRolled = entering
          ? "entry"
          : target.hasAttribute("data-down")
            ? "down"
            : "up";
      if (entering && target.closest(".dashboard-total"))
        data.activityTotalRolled = "entry";
      if (entering && target.closest(".dashboard-metrics"))
        data.summaryRolled = "entry";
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
        event.propertyName === "opacity" &&
        event.target.matches(
          'button.dashboard-tile[data-level="0"] > .rolling-count',
        )
      ) {
        document.documentElement.dataset.zeroTileReveal = "transitioned";
      }
      if (
        event.target.matches(
          ".dashboard-meter i, .dashboard-strip-fill, .dashboard-progress i",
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
          if (event.target.matches(".dashboard-work .dashboard-strip-fill")) {
            data.projectFill = "transitioned";
            if (event.target.closest(".dashboard-project:first-child")) {
              const style = getComputedStyle(event.target);
              data.projectFillTiming = `${style.transitionDelay}/${style.transitionDuration}`;
            }
          }
          if (event.target.matches(".dashboard-progress i"))
            data.goalFill = "transitioned";
        }
      }
    });
  });
  let releaseHistory!: () => void;
  const historyReady = new Promise<void>((resolve) => {
    releaseHistory = resolve;
  });
  await page.route("**/api/command", async (route) => {
    if (route.request().postDataJSON().command === "handoff_events")
      await historyReady;
    await route.continue();
  });
  await page.goto("/");
  const navigation = page.getByRole("navigation", {
    name: "Navigation",
    exact: true,
  });
  const overview = navigation.getByRole("button", {
    name: "Overview",
    exact: true,
  });
  const project = navigation
    .getByRole("button", { name: main.name })
    .filter({ has: page.getByText(main.name, { exact: true }) });
  const root = page.locator("html");
  const reveal = "|0,0 8px,210,0|0,0 8px,210,90|0,0 8px,210,180";
  await expect(overview).toHaveAttribute("aria-current", "page");
  await expect(root).toHaveAttribute("data-overview-reveal", reveal);
  const loadingTile = page
    .locator(".dashboard-calendar > .dashboard-tile")
    .first();
  try {
    await expect(loadingTile).toBeDisabled();
    await expect(loadingTile).toHaveCSS("opacity", "1");
    const placeholder = await loadingTile.elementHandle();
    releaseHistory();
    await expect(loadingTile).toBeEnabled();
    expect(await placeholder?.evaluate((tile) => tile.isConnected)).toBe(true);
    await expect(loadingTile).toHaveCSS("opacity", "1");
  } finally {
    releaseHistory();
  }
  await project.click();
  await expect(project).toHaveAttribute("aria-current", "page");
  await overview.click();
  const dashboard = page.locator(".overview-dashboard");
  const summary = dashboard.getByRole("region", { name: "Workspace summary" });
  const calendar = dashboard.getByRole("group", { name: "Daily activity" });
  const filters = page.getByRole("group", { name: "Overview filters" });

  await expect(calendar.getByRole("button")).toHaveCount(40);
  await expect(calendar.locator('[aria-current="date"]')).toHaveAttribute(
    "aria-label",
    / · 3 changes$/,
  );
  await expect(root).toHaveAttribute("data-overview-reveal", reveal.repeat(2));
  await expect(root).toHaveAttribute("data-summary-rolled", "entry");
  const metricTracks = summary.locator(".dashboard-metric .rolling-track");
  await expect(metricTracks.nth(0)).toHaveCSS("animation-delay", "0.048s");
  await expect(metricTracks.nth(1)).toHaveCSS("animation-delay", "0.104s");
  const openTasksFill = summary.locator(".dashboard-strip-fill");
  await expect(openTasksFill).toHaveCSS("transition-delay", "0.104s");
  await expect(openTasksFill).toHaveCSS("transition-duration", "0.58s");
  await expect(metricTracks.nth(1)).toHaveCSS("animation-duration", "0.58s");
  await expect(root).toHaveAttribute("data-tile-rolled", "entry");
  await expect(root).toHaveAttribute("data-activity-total-rolled", "entry");
  await expect(dashboard.locator(".dashboard-total .rolling-track")).toHaveCSS(
    "animation-delay",
    "0.048s",
  );
  await expect(
    calendar.locator('[aria-current="date"] .rolling-track'),
  ).toHaveCSS("animation-delay", "0.104s");
  await expect(calendar.locator('[aria-current="date"]')).toHaveCSS(
    "transition-delay",
    /^0\.104s, 0\.104s,/,
  );
  await expect(root).toHaveAttribute("data-zero-tile-reveal", "transitioned");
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
  await expect(root).toHaveAttribute(
    "data-project-fill-timing",
    "0.138s/0.58s",
  );
  await expect(
    dashboard.locator(".dashboard-project:first-child .rolling-track"),
  ).toHaveCSS("animation-delay", "0.138s");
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
  const activityRows = page.getByRole("dialog").locator(".dashboard-row");
  await expect(activityRows.locator(".dashboard-row-meta > svg")).toHaveCount(
    3,
  );
  const deliveredRow = activityRows.filter({
    hasText: "Publish release notes",
  });
  await expect(deliveredRow.locator("small > .status-icon.s-done")).toHaveCSS(
    "color",
    "rgb(127, 207, 155)",
  );
  await expect(deliveredRow.locator("small > span > span")).toHaveCSS(
    "color",
    "rgb(127, 207, 155)",
  );
  await expect(
    activityRows
      .filter({ hasText: "Check the release" })
      .locator("small > .status-icon.s-inProgress"),
  ).toBeVisible();
  await expect(activityRows.locator(".dashboard-swatch")).toHaveCount(0);
  const activityDrawer = page.getByRole("dialog");
  const activityBody = activityDrawer.locator(".dashboard-modal-body");
  await activityDrawer.evaluate((node) => (node.style.height = "142px"));
  await expect(activityBody).toHaveAttribute("data-fade-overflow", "");
  await expect(activityBody).toHaveCSS("--fade-bottom", "32px");
  await activityBody.evaluate((node) => (node.scrollTop = node.scrollHeight));
  await expect(activityBody).toHaveCSS("--fade-bottom", "0px");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await dashboard
    .getByRole("button", {
      name: /Ship the first version.*1 of 2 tasks delivered/,
    })
    .click();
  const goalDrawer = page.getByRole("dialog", {
    name: "Ship the first version",
  });
  const header = goalDrawer.locator(".modal-head");
  await expect(header.getByRole("button", { name: "Open goal" })).toBeVisible();
  await expect(header.locator("button").last()).toHaveAccessibleName("Close");
  await expect(goalDrawer.locator(".modal-footer")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(goalDrawer).toHaveCount(0);

  await page.evaluate(() => {
    delete document.documentElement.dataset.tileRolled;
    delete document.documentElement.dataset.overviewReveal;
    delete document.documentElement.dataset.projectFillTiming;
  });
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
  await expect(calendar.locator('[aria-current="date"]')).toHaveAttribute(
    "aria-label",
    / · 0 changes$/,
  );
  await expect(root).toHaveAttribute("data-tile-rolled", "down");
  await expect(root).toHaveAttribute("data-overview-reveal", reveal);
  await expect(root).toHaveAttribute(
    "data-project-fill-timing",
    "0.138s/0.58s",
  );
  await page.evaluate(() => {
    delete document.documentElement.dataset.overviewReveal;
    delete document.documentElement.dataset.projectFillTiming;
  });
  await filters
    .getByRole("combobox", { name: "Activity and delivery period" })
    .click();
  await page.getByRole("option", { name: "Last 7 days" }).click();
  await expect(calendar.getByRole("button")).toHaveCount(7);
  await expect(root).toHaveAttribute("data-overview-reveal", reveal);
  await expect(root).toHaveAttribute(
    "data-project-fill-timing",
    "0.138s/0.58s",
  );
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
  const archiveGroup = page.locator(".archive-project").first();
  await expect(archiveGroup).toBeVisible();
  await expect(archiveGroup).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  expect(new Set(panelColors).size).toBe(1);

  await page
    .getByRole("navigation", { name: "Navigation", exact: true })
    .getByRole("button", { name: "Overview", exact: true })
    .click();
  const today = calendar.locator('[aria-current="date"]');
  await expect(today).toHaveText("0");
  await expect(today.locator(".rolling-track")).toHaveCount(0);

  await page.evaluate(() => delete document.documentElement.dataset.tileRolled);
  await filters.getByRole("button", { name: "Project", exact: true }).click();
  await page
    .getByRole("menuitemradio", { name: "Overview project", exact: true })
    .click();
  await expect(today).toHaveAttribute("aria-label", / · 3 changes$/);
  await expect(root).toHaveAttribute("data-tile-rolled", "up");

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.evaluate(() => {
    delete document.documentElement.dataset.overviewReveal;
    delete document.documentElement.dataset.projectFillTiming;
  });
  await filters
    .getByRole("combobox", { name: "Activity and delivery period" })
    .click();
  await page.getByRole("option", { name: "Last 14 days" }).click();
  await expect(calendar.getByRole("button")).toHaveCount(14);
  expect(await root.getAttribute("data-overview-reveal")).toBeNull();
  expect(await root.getAttribute("data-project-fill-timing")).toBeNull();

  await project.click();
  await expect(project).toHaveAttribute("aria-current", "page");
  await page.reload();
  await expect(overview).toHaveAttribute("aria-current", "page");
  await expect(summary).toBeVisible();

  let releaseRetry!: () => void;
  const retryReady = new Promise<void>((resolve) => {
    releaseRetry = resolve;
  });
  let retryAllowed = false;
  await page.route("**/api/command", async (route) => {
    if (route.request().postDataJSON().command !== "handoff_events") {
      await route.continue();
    } else if (!retryAllowed) {
      await route.fulfill({ json: { error: "Failed to fetch" } });
    } else {
      await retryReady;
      await route.continue();
    }
  });
  await page.addInitScript(() =>
    localStorage.setItem("trama.language", "pt-BR"),
  );
  await page.reload();
  const recent = page.getByRole("region", { name: "Atividade recente" });
  const openActivity = recent.getByRole("button", { name: "Ver atividade" });
  const retryActivity = recent.getByRole("button", { name: "Tentar de novo" });
  try {
    await expect(recent.getByRole("alert")).toHaveText(
      "Não foi possível carregar a atividade recente",
    );
    await expect(openActivity).toBeDisabled();
    await recent
      .getByRole("img", { name: "Não foi possível conectar ao Trama." })
      .hover();
    await expect(page.locator(".tooltip")).toHaveText(
      "Não foi possível conectar ao Trama.",
    );
    retryAllowed = true;
    await retryActivity.click();
    await expect(retryActivity).toHaveAttribute("aria-busy", "true");
    await expect(
      retryActivity.locator(".pending-button-dots > span"),
    ).toHaveCount(3);
  } finally {
    releaseRetry();
  }
  await expect(openActivity).toBeEnabled();
  await expect(recent.getByRole("alert")).toHaveCount(0);
});

test("overview distributes open statuses within each project", async ({
  page,
  request,
}) => {
  await command(request, "create_workspace", { name: "Status distribution" });
  const small = await command<Project>(request, "save_project", {
    name: "Four statuses",
  });
  const large = await command<Project>(request, "save_project", {
    name: "Larger queue",
  });
  const { categories } = await command<Snapshot>(request, "load_snapshot");
  for (const [project, statuses] of [
    [small, ["backlog", "todo", "inProgress", "review"]],
    [large, ["inProgress", "inProgress", "todo", "todo", "todo"]],
  ] as const) {
    const category = categories.find((item) => item.projectId === project.id)!;
    for (const [index, status] of statuses.entries()) {
      await command(request, "save_task", {
        input: {
          projectId: project.id,
          title: `Task ${index + 1}`,
          assignee: project === large ? "agent" : "user",
          status,
          category: category.name,
        },
      });
    }
  }

  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Navigation", exact: true })
    .getByRole("button", { name: "Overview", exact: true })
    .click();
  const row = page
    .locator(".dashboard-project")
    .filter({ hasText: small.name });
  const fill = row.locator(".dashboard-strip-fill");
  const segments = fill.locator(":scope > span");
  await expect(row).toContainText("4 open");
  await expect(fill).toHaveCSS("transition-property", "clip-path");
  await expect(segments.first()).toHaveCSS("transition-duration", "0s");
  await expect(segments.getByRole("button")).toHaveCount(4);
  for (const [index, end] of ["25%", "50%", "75%", "100%"].entries()) {
    await expect(segments.nth(index)).toHaveCSS("--end", end);
  }
  const activeSegments = page.locator(".dashboard-meter i.active");
  await expect(activeSegments).toHaveCount(2);
  expect(
    await activeSegments.evaluateAll((items) =>
      items.map((item) => getComputedStyle(item, "::after").transitionDelay),
    ),
  ).toEqual(["0.228s", "0.276s"]);
});

test("task panels animate according to where they were opened", async ({
  page,
  request,
}) => {
  await command(request, "create_workspace", { name: "Task panel motion" });
  const project = await command<Project>(request, "save_project", {
    name: "Motion project",
  });
  const goal = await command<Goal>(request, "save_goal", {
    projectId: project.id,
    name: "Motion goal",
  });
  const { categories } = await command<Snapshot>(request, "load_snapshot");
  await command(request, "save_task", {
    input: {
      projectId: project.id,
      goalId: goal.id,
      title: "Motion task",
      assignee: "user",
      status: "todo",
      category: categories.find((item) => item.projectId === project.id)!.name,
    },
  });
  await command(request, "save_task", {
    input: {
      projectId: project.id,
      title: "Direct motion task",
      assignee: "agent",
      status: "inProgress",
      category: categories.find((item) => item.projectId === project.id)!.name,
    },
  });
  await page.addInitScript(() => {
    const start = document.startViewTransition.bind(document);
    document.startViewTransition = (options) => {
      const transition = start(options);
      void transition.ready.then(
        () => {
          const types = typeof options === "object" ? options.types : undefined;
          const type = types?.find((entry) => entry.startsWith("task-"));
          if (!type) return;
          const root = document.documentElement;
          root.dataset.taskMotion = type;
          root.dataset.taskExit = getComputedStyle(
            root,
            "::view-transition-old(task-preview)",
          ).animationName;
          const scrim = document.querySelector(".sheet-scrim");
          if (scrim) {
            const name = getComputedStyle(scrim).viewTransitionName;
            const backdrop = getComputedStyle(
              root,
              `::view-transition-new(${name})`,
            );
            root.dataset.taskBackdrop = backdrop.animationName;
            root.dataset.taskBackdropTiming = `${backdrop.animationDuration}/${backdrop.animationTimingFunction}`;
            root.dataset.taskBackdropOpacity = getComputedStyle(scrim).opacity;
          }
          const panel = getComputedStyle(
            root,
            "::view-transition-new(task-preview)",
          );
          root.dataset.taskPanel = panel.animationName;
          root.dataset.taskPanelTiming = `${panel.animationDuration}/${panel.animationTimingFunction}`;
          if (
            type === "task-overview-open" ||
            type === "task-overview-handoff"
          ) {
            root.dataset.taskLayers = [
              getComputedStyle(root, "::view-transition-group(root)").zIndex,
              getComputedStyle(root, "::view-transition-group(task-preview)")
                .zIndex,
            ].join("/");
            root.dataset.taskSurface = getComputedStyle(
              root,
              "::view-transition-image-pair(task-preview)",
            ).backgroundColor;
          }
        },
        () => {},
      );
      return transition;
    };
  });
  await page.goto("/");
  const root = page.locator("html");
  const sheet = page.locator(".sheet");
  const scrim = page.locator(".sheet-scrim");
  const close = sheet.getByRole("button", { name: "Close task", exact: true });
  const openFromOverview = async () => {
    await page
      .getByRole("navigation", { name: "Navigation" })
      .getByRole("button", { name: "Overview", exact: true })
      .click();
    await page
      .locator(".overview-dashboard")
      .getByRole("button", { name: /^Motion goal/ })
      .click();
    await page
      .getByRole("dialog", { name: "Motion goal" })
      .getByRole("button", { name: /^Motion task/ })
      .click();
    await expect(sheet).toHaveAttribute("data-entry-motion", "overview");
    await expect(root).toHaveAttribute(
      "data-task-motion",
      "task-overview-handoff",
    );
    await expect(root).toHaveAttribute("data-task-panel", "task-card-fade");
    await expect(root).toHaveAttribute("data-task-layers", "0/3");
    await expect(root).toHaveAttribute(
      "data-task-surface",
      await sheet.evaluate(
        (element) => getComputedStyle(element).backgroundColor,
      ),
    );
    await expect(root).toHaveAttribute(
      "data-task-panel-timing",
      "0.3s/ease-in-out",
    );
    await expect(root).toHaveAttribute("data-task-backdrop", "none");
    await expect(root).toHaveAttribute("data-task-backdrop-opacity", "1");
    await expect(scrim).toHaveCSS("animation-name", "none");
    await close.click();
    await expect(root).toHaveAttribute(
      "data-task-motion",
      "task-overview-close",
    );
    await expect(root).toHaveAttribute("data-task-exit", "task-card-fade");
    await expect(sheet).toHaveCount(0);
  };

  await openFromOverview();
  const card = page.locator(".board .card").filter({ hasText: /^Motion task/ });
  await card.click();
  await expect(sheet).toHaveAttribute("data-skip-entry", "true");
  await expect(root).toHaveAttribute("data-task-motion", "task-open");
  await expect(root).toHaveAttribute("data-task-backdrop", "task-card-fade");
  await expect(root).toHaveAttribute("data-task-backdrop-opacity", "1");
  await close.click();
  await expect(root).toHaveAttribute("data-task-motion", "task-close");
  await expect(sheet).toHaveCount(0);

  await page
    .getByRole("radiogroup", { name: "Board view" })
    .getByRole("radio", { name: /^List/ })
    .click();
  const row = page
    .locator(".board-list")
    .getByRole("button", { name: /^Motion task/ });
  await row.click();
  await expect(row).toHaveCSS("transition-property", "background-color");
  await expect(sheet).toHaveAttribute("data-entry-motion", "list");
  await expect(sheet).toHaveCSS("animation-name", "task-list-sheet-in");
  await expect(scrim).toHaveCSS("animation-name", "task-card-fade");
  await expect(scrim).toHaveCSS("animation-duration", "0.22s");
  await close.click();
  await expect(root).toHaveAttribute("data-task-motion", "task-list-close");
  await expect(root).toHaveAttribute("data-task-exit", "task-list-sheet-in");
  await expect(sheet).toHaveCount(0);

  await openFromOverview();
  await expect(row).toBeVisible();
  await page
    .getByRole("navigation", { name: "Navigation" })
    .getByRole("button", { name: "Overview", exact: true })
    .click();
  await page
    .locator(".dashboard-agent")
    .getByRole("button", { name: /Direct motion task/ })
    .click();
  await expect(root).toHaveAttribute("data-task-motion", "task-overview-open");
  await expect(root).toHaveAttribute("data-task-layers", "0/3");
  await expect(root).toHaveAttribute(
    "data-task-panel-timing",
    "0.3s/ease-in-out",
  );
  await expect(root).toHaveAttribute(
    "data-task-backdrop-timing",
    "0.3s/ease-in-out",
  );
});
