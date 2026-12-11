import {
  test,
  expect,
  type APIRequestContext,
  type Page,
} from "@playwright/test";
import {
  access,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  rmdir,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { GitSnapshot, Snapshot, Workspaces } from "../src/lib/types";
async function command<T>(
  request: APIRequestContext,
  command: string,
  args = {},
): Promise<T> {
  const response = await request.post("/api/command", {
    data: { command, args },
  });
  expect(response.ok()).toBeTruthy();
  const body = await response.json();
  expect(body.error).toBeUndefined();
  return body.result;
}

async function openWorkspaceActions(page: Page, workspace: string) {
  const button = page.getByRole("button", {
    name: `Actions for ${workspace}`,
    exact: true,
  });
  await button.scrollIntoViewIfNeeded();
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
  await button.click();
}

async function selectWorkspaceAction(
  page: Page,
  workspace: string,
  action: "Remove from list…" | "Delete…",
) {
  const menu = page.getByRole("menu", {
    name: `Actions for ${workspace}`,
    exact: true,
  });
  const firstItem = menu.getByRole("menuitem").first();
  const target = menu.getByRole("menuitem", { name: action, exact: true });
  await expect(firstItem).toBeFocused();
  await page.keyboard.press("End");
  if (action === "Remove from list…") await page.keyboard.press("ArrowUp");
  await expect(target).toBeFocused();
  await page.keyboard.press("Enter");
}

const projectTab = (page: Page, name: "Home" | "Board") =>
  page
    .getByRole("radiogroup", { name: "Project view", exact: true })
    .getByRole("radio", { name, exact: true });
const boardTab = (page: Page) => projectTab(page, "Board").click();
const openProject = (page: Page, name: string) =>
  page
    .getByRole("navigation", { name: "Navigation", exact: true })
    .getByRole("button", { name })
    .filter({ has: page.getByText(name, { exact: true }) })
    .click();

async function openBoard(page: Page) {
  await boardTab(page);
  await expect(page.locator(".goal-board-surface")).toBeVisible();
}

async function showGoals(page: Page) {
  await projectTab(page, "Home").click();
  await expect(
    page.getByRole("region", { name: "Goals", exact: true }),
  ).toBeVisible();
}

test("startup recovers and History restores navigation when Git cannot load", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const snapshot: Snapshot = {
    source: "database",
    databasePath: "/test/workspace.sqlite",
    projects: [
      {
        id: "project",
        name: "Recovered project",
        repositoryPath: "/test/repo",
        documentsFolder: null,
        icon: null,
        color: 0,
        createdAt: 0,
      },
    ],
    tasks: [],
    categories: [],
    areas: [],
    documents: [],
    goals: [],
    agentProfiles: [],
  };
  const git: GitSnapshot = {
    root: "/test/repo",
    currentBranch: "main",
    mainBranch: "main",
    branches: [],
    commits: [],
    workingChanges: [],
    webUrl: null,
  };
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let releaseGit!: () => void;
  const gitGate = new Promise<void>((resolve) => {
    releaseGit = resolve;
  });
  let recovering = false;
  let gitFailed = false;
  let rejectGit = false;
  let retryGit = Promise.resolve();
  const replacementRepository = "/test/replacement-repo";
  let snapshotChanged = false;
  await page.route("**/api/command", async (route) => {
    const { command: action, args } = route.request().postDataJSON();
    if (
      (action === "load_snapshot" || action === "poll_snapshot") &&
      !recovering
    ) {
      await gate;
      await route.fulfill({ json: { error: "Simulated workspace error" } });
      return;
    }
    if (action === "poll_snapshot") {
      await route.fulfill({
        json: {
          result: {
            version: snapshotChanged ? "replaced" : "recovered",
            snapshot:
              snapshotChanged && args.version !== "replaced" ? snapshot : null,
          },
        },
      });
      return;
    }
    if (action === "git_snapshot" && !gitFailed) {
      await gitGate;
      gitFailed = true;
      await route.fulfill({
        json: { error: "Couldn't read a Git repository in this folder." },
      });
      return;
    }
    if (action === "git_snapshot" && rejectGit) {
      await route.fulfill({
        json: { error: "Couldn't read a Git repository in this folder." },
      });
      return;
    }
    if (action === "git_snapshot") await retryGit;
    if (action === "save_project") {
      const { repositoryPath } = args;
      expect(repositoryPath).toBe(replacementRepository);
      snapshot.projects[0].repositoryPath = repositoryPath;
      git.root = repositoryPath;
      snapshotChanged = true;
      rejectGit = false;
      await route.fulfill({ json: { result: snapshot.projects[0] } });
      return;
    }
    if (action === "choose_directory") {
      await route.fulfill({ json: { result: replacementRepository } });
      return;
    }
    const result =
      action === "load_snapshot"
        ? snapshot
        : action === "list_workspaces"
          ? ({
              active: snapshot.databasePath,
              pinned: true,
              organized: false,
              workspaces: [],
            } satisfies Workspaces)
          : action === "git_snapshot"
            ? git
            : action === "list_pull_requests"
              ? { items: [], unavailable: null }
              : [];
    await route.fulfill({ json: { result } });
  });
  let loadApp!: () => void;
  const appGate = new Promise<void>((resolve) => {
    loadApp = resolve;
  });
  await page.route("**/src/main.tsx", async (route) => {
    await appGate;
    await route.continue();
  });
  await page.goto("/", { waitUntil: "commit" });
  const startupMark = page.locator("#startup-mark");
  try {
    await expect(page.locator("#root")).toBeEmpty();
    await expect(startupMark).toBeVisible();
    await expect(page.locator("html")).toHaveCSS(
      "background-color",
      "rgb(10, 10, 11)",
    );
    loadApp();
    await expect(page.locator(".startup-loading")).toHaveCount(1);
    await expect(startupMark).toBeVisible();
  } finally {
    loadApp();
    release();
  }
  await expect(
    page.getByRole("heading", { name: "Couldn't open the workspace" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "View diagnostics" }).click();
  await expect(
    page.getByRole("dialog").getByText("Simulated workspace error"),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  recovering = true;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(
    page.getByRole("button", { name: "Overview", exact: true }),
  ).toHaveAttribute("aria-current", "page");
  await expect(startupMark).toBeHidden();
  await openProject(page, "Recovered project");
  await expect(projectTab(page, "Home")).toBeChecked();
  const historyTab = page.getByRole("radio", { name: "History", exact: true });
  const globalNavigation = page.getByRole("button", {
    name: "Toggle global navigation",
  });
  const navigationOverlay = page.locator(".sidebar-navigation[data-open]");
  await historyTab.press("Enter");
  try {
    await expect(historyTab).toBeChecked();
    await expect(globalNavigation).toHaveCount(0);
    await page.keyboard.press("ControlOrMeta+Shift+B");
    await expect(navigationOverlay).toHaveCount(0);
    await expect(
      page.getByRole("status", { name: "Loading Git history…" }),
    ).toBeVisible();
    await expect(
      page.locator(".history-loading-commits .skeleton-row"),
    ).toHaveCount(6);
    await expect(
      page.locator(".history-loading-files .skeleton-row"),
    ).toHaveCount(3);
  } finally {
    releaseGit();
  }
  await expect(
    page.getByText("Couldn't read the repository", { exact: true }),
  ).toBeVisible();
  await expect(globalNavigation).toHaveCount(0);
  const detail = page.getByRole("img", {
    name: "Couldn't read a Git repository in this folder.",
  });
  await detail.hover();
  await expect(page.locator(".tooltip")).toHaveText(
    "Couldn't read a Git repository in this folder.",
  );
  const navigation = page.getByRole("navigation", {
    name: "Navigation",
    exact: true,
  });
  await expect(
    navigation.getByRole("button", { name: "Overview", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Collapse sidebar" }).click();
  await page.mouse.move(600, 300);
  await expect(page.locator(".sidebar")).toHaveAttribute("inert", "");
  await page.getByRole("button", { name: "Expand sidebar" }).click();
  await expect(
    navigation.getByRole("button", { name: "Overview" }),
  ).toBeVisible();
  let releaseRetry!: () => void;
  retryGit = new Promise<void>((resolve) => {
    releaseRetry = resolve;
  });
  const retry = page.getByRole("button", { name: "Try again", exact: true });
  try {
    await retry.click();
    await expect(retry).toHaveAttribute("aria-busy", "true");
    await expect(retry.locator(".pending-button-dots > span")).toHaveCount(3);
    await expect(globalNavigation).toHaveCount(0);
  } finally {
    releaseRetry();
  }
  await expect(
    page.getByText("The history shows up here after the first commit."),
  ).toBeVisible();
  const historyNav = page
    .locator(".sidebar-history")
    .getByRole("navigation", { name: "History", exact: true });
  await expect(historyNav).toBeVisible();
  await expect(globalNavigation).toHaveCount(0);
  await page.keyboard.press("ControlOrMeta+Shift+B");
  await expect(navigationOverlay).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(navigationOverlay).toHaveCount(0);

  rejectGit = true;
  await projectTab(page, "Home").click();
  await page.getByRole("radio", { name: "History", exact: true }).click();
  await expect(
    page.getByText("Couldn't read the repository", { exact: true }),
  ).toBeVisible();
  await expect(
    navigation.getByRole("button", { name: "Overview" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Choose another repository" }).click();
  const editProject = page.getByRole("dialog", { name: "Edit project" });
  const changeRepository = editProject.getByRole("button", {
    name: "Change repository folder",
  });
  await changeRepository.hover();
  await expect(editProject.locator(".tooltip")).toHaveText(
    "Change repository folder",
  );
  await changeRepository.click();
  await editProject.getByText("Local repository", { exact: true }).hover();
  await expect(editProject.locator(".tooltip")).toHaveText(
    replacementRepository,
  );
  await editProject.getByRole("button", { name: "Save project" }).click();
  await expect(editProject).toBeHidden();
  await expect(historyNav).toBeVisible();
});

test("Notes restores navigation while its folder is missing and recovers on retry", async ({
  page,
  request,
}, info) => {
  const { home } = JSON.parse(
    await readFile("../.trama-local/e2e-state.json", "utf8"),
  );
  const notes = join(home, `missing-notes-${info.project.name}`);
  await command(request, "create_workspace", {
    name: `Notes recovery ${info.project.name}`,
  });
  const projectName = "Notes recovery project";
  await mkdir(notes);
  await command(request, "save_project", {
    name: projectName,
    documentsFolder: notes,
  });
  await rmdir(notes);

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.getByRole("button", { name: projectName, exact: true }).click();
  const notesTab = page.getByRole("radio", { name: "Notes", exact: true });
  await notesTab.click();

  const failure = page.getByText("The notes folder didn't open", {
    exact: true,
  });
  const overview = page
    .getByRole("navigation", { name: "Navigation" })
    .getByRole("button", { name: "Overview", exact: true });
  await expect(failure).toBeVisible();
  await expect(overview).toBeVisible();
  await page.getByRole("button", { name: "Vaults", exact: true }).click();
  await expect(page.getByText("No vault could be opened.")).toBeVisible();
  const vaultView = page
    .locator(".topbar")
    .getByRole("radiogroup", { name: "Vault view" });
  await vaultView.getByRole("radio", { name: "Folders" }).click();
  const folderIssues = page.getByRole("region", { name: "Vault folders" });
  await expect(folderIssues.getByRole("listitem")).toHaveCSS(
    "border-width",
    "0px",
  );
  await expect(
    folderIssues.getByRole("button", { name: "Change vault folder" }),
  ).toBeVisible();
  let releaseRead!: () => void;
  const retryRead = new Promise<void>((resolve) => {
    releaseRead = resolve;
  });
  await page.route("**/api/command", async (route) => {
    if (route.request().postDataJSON()?.command === "list_documents")
      await retryRead;
    await route.continue();
  });
  const retry = folderIssues.getByRole("button", {
    name: "Try again",
    exact: true,
  });
  try {
    await retry.focus();
    await retry.press("Enter");
    await expect(retry).toBeVisible();
    await expect(retry).toBeDisabled();
    await expect(retry).toBeFocused();
    await expect(retry).toHaveAttribute("aria-busy", "true");
    await expect(retry.getByText("Try again")).toBeVisible();
    await expect(retry.locator(".vault-retry-dots > span")).toHaveCount(3);
    await expect(retry.locator(".vault-retry-dots")).toHaveCSS("opacity", "1");
    const dots = await retry
      .locator(".vault-retry-dots > span")
      .evaluateAll((elements) =>
        elements.map((element) => {
          const { width, height } = element.getBoundingClientRect();
          return [width, height];
        }),
      );
    expect(dots).toEqual([
      [4, 4],
      [4, 4],
      [4, 4],
    ]);
    await expect(
      folderIssues.getByText("The folder didn't open."),
    ).toBeVisible();
  } finally {
    releaseRead();
  }
  await expect(retry).toBeEnabled();
  await expect(retry.locator(".vault-retry-dots")).toHaveCSS("opacity", "0");
  await expect(retry.locator(".vault-retry-mark > .icon")).toHaveCSS(
    "opacity",
    "1",
  );
  await mkdir(notes, { recursive: true });
  await writeFile(join(notes, "Recovered note.md"), "# Recovered note");
  await retry.click();
  await expect(folderIssues.getByText("Folder connected")).toBeVisible();
  await vaultView.getByRole("radio", { name: "Notes" }).click();
  await page
    .getByRole("table", { name: "Notes" })
    .getByText("Recovered note")
    .click();
  await expect(failure).toBeHidden();
  await expect(overview).toHaveCount(0);
  await expect(
    page.locator(".sidebar-notes").getByText("Recovered note", { exact: true }),
  ).toBeVisible();
});

test("vault search keeps the previous results until the next search is ready", async ({
  page,
  request,
}) => {
  const notes = await mkdtemp(join(tmpdir(), "trama-vault-search-"));
  try {
    await writeFile(join(notes, "Roadmap.md"), "# Planejamento");
    await command(request, "create_workspace", { name: "Vault search" });
    await command(request, "save_project", {
      name: "Search project",
      documentsFolder: notes,
    });
    await page.goto("/");
    await page.getByRole("button", { name: "Vaults", exact: true }).click();
    const search = page.getByRole("searchbox", { name: "Search all vaults" });
    const table = page.getByRole("table", { name: "Notes", exact: true });
    const empty = page.getByText("No notes found");
    const note = table.getByRole("row", { name: /Roadmap/ });
    const skeleton = page.locator(".vault-loading-row");
    await expect(note).toBeVisible();
    await search.fill("zz");
    await expect(empty).toBeVisible();

    let releaseSearch = () => {};
    let responseGate: Promise<void>;
    const isSearch = (req: import("@playwright/test").Request) =>
      req.url().endsWith("/api/command") &&
      req.postDataJSON()?.command === "search_documents";
    await page.route("**/api/command", async (route) => {
      if (isSearch(route.request())) await responseGate;
      await route.continue();
    });
    async function searchWhileShowing(value: string, previous: typeof note) {
      responseGate = new Promise((release) => {
        releaseSearch = release;
      });
      try {
        const pending = page.waitForRequest(isSearch);
        await search.fill(value);
        await pending;
        await expect(previous).toBeVisible();
        await expect(skeleton).toHaveCount(0);
        await expect(table).toHaveCount(previous === empty ? 0 : 1);
      } finally {
        releaseSearch();
      }
    }

    await searchWhileShowing("zzk", empty);
    await expect(page.getByRole("status", { name: "Searching…" })).toHaveCount(
      0,
    );
    await expect(empty).toBeVisible();
    await searchWhileShowing("planejamento", empty);
    await expect(note.getByText("Planejamento")).toBeVisible();
    await searchWhileShowing("zzzz", note);
    await expect(empty).toBeVisible();
    const emptyState = page.locator(".results-empty");
    await expect(emptyState).toHaveCSS("animation-name", "vault-result-in");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await emptyState.getByRole("button", { name: "Clear search" }).click();
    await expect(note).toBeVisible();
    await expect(note).toHaveCSS("animation-name", "none");
    await expect(search).toBeFocused();
  } finally {
    await rm(notes, { recursive: true, force: true });
  }
});

test("empty workspace guidance and compact notes keep their context", async ({
  page,
  request,
}, info) => {
  const { home } = JSON.parse(
    await readFile("../.trama-local/e2e-state.json", "utf8"),
  );
  const notes = join(home, `compact-notes-${info.project.name}`);
  for (const folder of ["engineering", "product"]) {
    await mkdir(join(notes, folder), { recursive: true });
    await writeFile(join(notes, folder, "Requirements.md"), `# ${folder}`);
  }
  await command(request, "create_workspace", {
    name: `Compact layout ${info.project.name}`,
  });
  await page.setViewportSize({ width: 900, height: 600 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  const newTask = page.getByRole("menuitem", { name: "New task" });
  await expect(newTask).toHaveAttribute("aria-disabled", "true");
  await expect(newTask).toHaveAccessibleDescription("Add a project first.");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  const projectName = "Product Collaboration and Engineering Operations";
  await command(request, "save_project", {
    name: projectName,
    documentsFolder: notes,
  });
  await command(request, "save_project", { name: "Project without a vault" });
  const documentRequest = page.waitForRequest(
    (req) =>
      req.url().endsWith("/api/command") &&
      req.postDataJSON()?.command === "list_documents",
  );
  let releaseRead!: () => void;
  const reading = new Promise<void>((resolve) => {
    releaseRead = resolve;
  });
  await page.route("**/api/command", async (route) => {
    if (route.request().postDataJSON()?.command === "list_documents")
      await reading;
    await route.continue();
  });
  await page.reload();
  await page.getByRole("button", { name: "Vaults", exact: true }).click();
  await documentRequest;
  const vaultStatus = page.getByRole("status", { name: "Reading the folder…" });
  const notesTable = page.getByRole("table", { name: "Notes", exact: true });
  try {
    await expect(vaultStatus).toBeAttached();
    await expect(page.locator(".vault-loading-row")).toHaveCount(6);
    await expect(notesTable).toHaveCSS("border-width", "0px");
  } finally {
    releaseRead();
  }
  const vaultCount = page.locator(".vault-pages").getByRole("status");
  await expect(vaultCount).toHaveText("2 notes on this page");
  await expect(vaultStatus).toHaveCount(0);
  await expect(notesTable).toHaveCSS("border-width", "0px");
  await page.screenshot({ path: info.outputPath("vaults-lists.png") });
  const search = page.getByRole("searchbox", { name: "Search all vaults" });
  await search.fill("a note that does not exist");
  const vaultEmpty = page.locator(".results-empty");
  await expect(vaultEmpty.getByRole("status")).toContainText("No notes found");
  await expect(vaultEmpty).toHaveCSS("border-width", "0px");
  await expect(vaultCount).toHaveCount(0);
  await expect(
    page.getByRole("table", { name: "Notes", exact: true }),
  ).toHaveCount(0);
  const vaultView = page
    .locator(".topbar")
    .getByRole("radiogroup", { name: "Vault view" });
  const folders = page.getByRole("region", { name: "Vault folders" });
  await expect(folders).toHaveCount(0);
  await vaultView.getByRole("radio", { name: "Folders" }).click();
  await expect(folders).toHaveText(/Project without a vault/);
  const newFolder = join(notes, "linked-vault");
  await mkdir(newFolder);
  await folders.getByRole("button", { name: "Choose folder" }).click();
  const folderDialog = page.getByRole("dialog", {
    name: "Notes folder for Project without a vault",
  });
  const folderPath = folderDialog.getByRole("textbox", {
    name: "Notes folder path",
  });
  await folderPath.fill(newFolder);
  await folderPath.press("Enter");
  await expect(folderDialog).toHaveCount(0);
  await expect(
    folders
      .getByRole("listitem")
      .filter({ hasText: "Project without a vault" }),
  ).toContainText("Folder connected");
  const copyFolder = folders.getByRole("button", {
    name: "Copy path of Project without a vault",
  });
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (path: string) => {
          document.documentElement.dataset.copiedFolder = path;
        },
      },
    });
  });
  await copyFolder.click();
  await expect(page.locator("html")).toHaveAttribute(
    "data-copied-folder",
    await realpath(newFolder),
  );
  await expect(copyFolder.locator(".copy-icon")).toHaveClass(/\bcopied\b/);
  await vaultView.getByRole("radio", { name: "Notes" }).click();
  await expect(search).toHaveValue("a note that does not exist");
  await page.screenshot({ path: info.outputPath("vaults-empty-search.png") });
  await vaultEmpty.getByRole("button", { name: "Clear search" }).click();
  await expect(search).toBeFocused();
  await expect(search).toHaveValue("");
  const locations = page.locator(".vault-note-location");
  await expect(locations.filter({ hasText: "/ engineering" })).toBeVisible();
  await expect(locations.filter({ hasText: "/ product" })).toBeVisible();

  await locations.filter({ hasText: "/ engineering" }).click();
  const product = page
    .locator(".tree-row")
    .getByText("Requirements", { exact: true })
    .last();
  await product.click({ modifiers: ["ControlOrMeta"] });
  const engineeringTab = page.getByRole("tab", {
    name: "Requirements · engineering",
  });
  const productTab = page.getByRole("tab", { name: "Requirements · product" });
  await expect(productTab).toHaveAttribute("aria-selected", "true");
  await productTab.press("ArrowLeft");
  await expect(engineeringTab).toBeFocused();
  await expect(engineeringTab).toHaveAttribute("aria-selected", "true");
  await engineeringTab.press("Shift+ArrowRight");
  await expect(
    page.getByRole("tablist", { name: "Open notes" }).getByRole("tab").last(),
  ).toHaveAccessibleName("Requirements · engineering");
});

test("workspace search opens matches across projects and grows with results", async ({
  page,
  request,
}, info) => {
  const { home } = JSON.parse(
    await readFile("../.trama-local/e2e-state.json", "utf8"),
  );
  const notes = join(home, `search-notes-${info.project.name}`);
  await mkdir(notes, { recursive: true });
  await writeFile(
    join(notes, "Guide.md"),
    "# Guide\n\nPrevenção na documentação.",
  );
  await command(request, "create_workspace", {
    name: `Search ${info.project.name}`,
  });
  await command(request, "save_project", { name: "First project" });
  const project = await command<{ id: string }>(request, "save_project", {
    name: "Prevenção",
    documentsFolder: notes,
  });
  const goal = await command<{ id: string }>(request, "save_goal", {
    projectId: project.id,
    name: "Plano de prevenção",
  });
  const category = (
    await command<Snapshot>(request, "load_snapshot")
  ).categories.find((item) => item.projectId === project.id)!.name;
  const task = await command<{ id: string }>(request, "save_task", {
    input: {
      projectId: project.id,
      goalId: goal.id,
      title: "Rever prevenção",
      details: "",
      category,
      assignee: "user",
      status: "todo",
    },
  });
  await command(request, "add_note", {
    projectId: project.id,
    taskId: task.id,
    body: "Prevenção na anotação.",
  });

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const dialog = page.getByRole("dialog", { name: "Search workspace" });
  const input = dialog.getByRole("combobox");
  const matches = dialog.getByRole("option");
  const openSearch = () =>
    page.getByRole("button", { name: "Search", exact: true }).click();
  await openSearch();
  await expect(
    dialog.getByRole("button", { name: "Close", exact: true }),
  ).toHaveCount(0);
  await expect(input).toBeFocused();
  await expect(matches).toHaveCount(0);
  await expect(dialog.getByText("No recent items")).toBeVisible();
  await expect
    .poll(async () => (await dialog.boundingBox())?.height ?? 0)
    .toBeGreaterThan(180);
  const empty = (await dialog.boundingBox())!;
  expect(empty.height).toBeLessThan(230);
  await input.press("Escape");
  await expect(dialog).toBeHidden();
  await openSearch();
  await page.mouse.click(1, 1);
  await expect(dialog).toBeHidden();
  await page
    .getByRole("button", { name: "First project", exact: true })
    .click();
  await openSearch();
  await expect(matches.first()).toContainText("First project");
  await expect(dialog.getByText("No recent items")).toBeHidden();
  const viewport = dialog.locator(".search-viewport");
  // The recent row can render before ResizeObserver sizes its viewport.
  await expect
    .poll(() =>
      viewport.evaluate((frame) => {
        const content = frame.querySelector<HTMLElement>(".search-content");
        return Boolean(
          content?.offsetHeight && frame.clientHeight === content.offsetHeight,
        );
      }),
    )
    .toBe(true);
  const recentHeight = (await dialog.boundingBox())!.height;
  let releaseSearch!: () => void;
  const searchGate = new Promise<void>((resolve) => {
    releaseSearch = resolve;
  });
  await page.route("**/api/command", async (route) => {
    const body = route.request().postDataJSON();
    if (body?.command === "search_workspace" && body.args.query === "PREVENCAO")
      await searchGate;
    await route.continue();
  });
  let pendingInputPadding = "";
  const skeleton = dialog.getByRole("status", { name: "Searching…" });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 1000));
  try {
    await input.fill("PREVENCAO");
    await expect(
      dialog.getByRole("button", { name: "Clear search" }),
    ).toBeVisible();
    await expect(skeleton).toHaveCount(0);
    await page.clock.runFor(600);
    await expect(viewport).toHaveAttribute("aria-busy", "true");
    await expect(skeleton).toBeVisible();
    await expect(skeleton.locator(".skeleton-row")).toHaveCount(7);
    await expect(skeleton.locator(".skeleton-icon").first()).toBeInViewport({
      ratio: 1,
    });
    await expect(skeleton).toHaveCSS("opacity", "1");
    await expect(viewport.locator(".search-content")).toHaveCSS("opacity", "0");
    await expect
      .poll(async () => (await dialog.boundingBox())!.height)
      .toBeGreaterThan(recentHeight);
    await input.press("Enter");
    await expect(dialog).toBeVisible();
    await viewport.evaluate((element) => {
      element.addEventListener("transitionrun", (event) => {
        if (event.target !== element) return;
        const content = element.querySelector(".search-content")!;
        element.setAttribute(
          "data-scroll-during-resize",
          `${getComputedStyle(element).overflowY}:${content.scrollHeight > content.clientHeight}`,
        );
        element.setAttribute(
          "data-resize-transition",
          (event as TransitionEvent).propertyName,
        );
      });
    });
    pendingInputPadding = await input.evaluate(
      (element) => getComputedStyle(element).paddingRight,
    );
  } finally {
    releaseSearch();
    await page.clock.resume();
  }
  await expect(matches).toHaveCount(5);
  await expect(skeleton).toHaveCount(0);
  await expect(viewport.locator(".search-loading")).toBeHidden();
  await expect(input).toBeFocused();
  await expect(input).toHaveCSS("padding-right", pendingInputPadding);
  await expect(dialog.locator(".search-viewport")).toHaveAttribute(
    "data-resize-transition",
    /^(height|block-size)$/,
  );
  await expect(dialog.locator(".search-viewport")).toHaveAttribute(
    "data-scroll-during-resize",
    "clip:false",
  );
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect((await dialog.boundingBox())!.height).toBeGreaterThan(recentHeight);
  await expect(matches.first()).toContainText("Project");
  expect((await dialog.boundingBox())!.height).toBeGreaterThan(empty.height);
  const originalViewport = page.viewportSize()!;
  const scroll = dialog.locator(".search-content");
  await expect(scroll).not.toHaveAttribute("data-fade-overflow");
  await page.setViewportSize({ ...originalViewport, height: 360 });
  await expect(scroll).toHaveAttribute("data-fade-overflow", "");
  await expect(scroll).toHaveCSS("overflow-y", "auto");
  expect(
    await scroll.evaluate((element) => {
      element.scrollTop = 40;
      return element.scrollTop;
    }),
  ).toBeGreaterThan(0);
  await expect
    .poll(() =>
      scroll.evaluate((element) =>
        parseFloat(element.style.getPropertyValue("--fade-top")),
      ),
    )
    .toBeGreaterThan(0);
  await scroll.evaluate(
    (element) => (element.scrollTop = element.scrollHeight),
  );
  await expect
    .poll(() =>
      scroll.evaluate((element) =>
        element.style.getPropertyValue("--fade-bottom"),
      ),
    )
    .toBe("0px");
  await page.setViewportSize(originalViewport);
  await input.press("ArrowDown");
  await expect(matches.nth(1)).toHaveAttribute("aria-selected", "true");
  await input.press("Enter");
  await expect(
    page.getByLabel("Prevenção · Goal: Plano de prevenção"),
  ).toBeVisible();

  await openSearch();
  await input.fill("Rever prevenção");
  await matches.filter({ hasText: "Task" }).click();
  await expect(page.getByRole("tab", { name: "Briefing" })).toHaveAttribute(
    "aria-selected",
    "true",
  );

  await page.keyboard.press("ControlOrMeta+k");
  await input.fill("na anotacao");
  await matches.first().click();
  await expect(page.getByRole("tab", { name: "History" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(page.getByText("Prevenção na anotação.")).toBeVisible();

  await page.keyboard.press("ControlOrMeta+k");
  await input.fill("Guide");
  await matches.first().click();
  await expect(page.getByRole("heading", { name: "Guide" })).toBeVisible();

  await page.setViewportSize({ width: 390, height: 750 });
  await openSearch();
  await input.fill("invalid query");
  await expect(dialog.getByText("No results", { exact: true })).toBeVisible();
  await expect(dialog.locator(".search-foot")).toHaveCount(0);

  const clearSearch = dialog.getByRole("button", { name: "Clear search" });
  await clearSearch.hover();
  await page.mouse.down();
  await expect(input).toBeFocused();
  await page.mouse.up();
  await expect(input).toBeFocused();
  await expect(input).toHaveValue("");
  const recent = dialog.getByRole("listbox", { name: "Recently opened" });
  await expect(recent.getByRole("option")).toHaveCount(3);
  await expect(recent.getByRole("option").first()).toContainText(
    "Rever prevenção",
  );
  await input.fill("prevencao");
  await expect(matches.first()).toContainText("Project");
  const narrow = (await dialog.boundingBox())!;
  expect(narrow.x + narrow.width).toBeLessThan(390);
  await input.press("Enter");
  await expect(
    page.getByRole("radio", { name: "Home", exact: true }),
  ).toHaveAttribute("aria-checked", "true");

  await page.reload();
  await openSearch();
  await expect(recent.getByRole("option")).toHaveCount(3);
  await expect(recent.getByRole("option").first()).toContainText("Project");
  await input.press("ArrowDown");
  await input.press("ArrowDown");
  await input.press("ArrowDown");
  await input.press("Enter");
  await expect(
    page.getByRole("radiogroup", { name: "Project view" }).getByRole("radio", {
      name: "Board",
      exact: true,
    }),
  ).toHaveAttribute("aria-checked", "true");
  await page.setViewportSize(originalViewport);
  await expect(
    page.getByLabel("Prevenção · Goal: Plano de prevenção"),
  ).toBeVisible();

  await command(request, "create_workspace", {
    name: `Empty search ${info.project.name}`,
  });
  await page.reload();
  await openSearch();
  await expect(matches).toHaveCount(0);
});

test("workspace search keeps partial matches usable and retries a failed query", async ({
  page,
  request,
}, info) => {
  const { home } = JSON.parse(
    await readFile("../.trama-local/e2e-state.json", "utf8"),
  );
  const notes = join(
    home,
    `search-recovery-${info.project.name}-${info.repeatEachIndex}`,
  );
  await mkdir(notes);
  await command(request, "create_workspace", {
    name: `Search recovery ${info.project.name}`,
  });
  await command(request, "save_project", { name: "Current project" });
  await command(request, "save_project", {
    name: "Orion project",
    documentsFolder: notes,
  });
  await rmdir(notes);

  const guideQuery = "Orion guide";
  let rejectGuideSearch = false;
  let guideRequests = 0;
  await page.route("**/api/command", async (route) => {
    const { command: action, args } = route.request().postDataJSON();
    if (action === "search_workspace" && args.query === guideQuery) {
      guideRequests += 1;
      if (rejectGuideSearch) {
        rejectGuideSearch = false;
        await route.fulfill({ json: { error: "Simulated search error" } });
        return;
      }
    }
    await route.continue();
  });

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page
    .getByRole("button", { name: "Current project", exact: true })
    .click();
  const openSearch = () =>
    page.getByRole("button", { name: "Search", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Search workspace" });
  const input = dialog.getByRole("combobox");
  const matches = dialog.getByRole("option");
  const partial = dialog.getByRole("status").filter({
    hasText: "Some notes folders were left out of the search.",
  });
  await openSearch();
  await input.fill("Orion");
  await expect(partial).toBeVisible();
  await expect(matches).toHaveCount(1);
  await matches.filter({ hasText: "Orion project" }).click();
  await expect(dialog).toBeHidden();
  await expect(
    page.getByRole("button", { name: "Orion project", exact: true }),
  ).toHaveAttribute("aria-current", "page");

  await openSearch();
  await input.fill(guideQuery);
  await expect(partial).toContainText("No results");
  await expect(matches).toHaveCount(0);

  await mkdir(notes);
  await writeFile(join(notes, "Orion guide.md"), "# Orion guide\n");
  rejectGuideSearch = true;
  await input.fill("missing query");
  await expect(dialog.locator(".search-viewport")).toHaveAttribute(
    "aria-busy",
    "false",
  );
  await expect(dialog.getByText("No results", { exact: true })).toBeVisible();
  await expect(partial).toHaveCount(0);
  await input.fill(guideQuery);
  await expect(dialog.getByRole("alert")).toContainText(
    "Couldn't complete the search",
  );
  await dialog.getByRole("button", { name: "Retry", exact: true }).click();

  await expect(input).toBeFocused();
  await expect(input).toHaveValue(guideQuery);
  await expect(dialog.getByRole("alert")).toHaveCount(0);
  await expect(partial).toHaveCount(0);
  await expect(matches).toHaveCount(1);
  await expect(matches.first()).toContainText(guideQuery);
  expect(guideRequests).toBe(3);
  await input.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("heading", { name: guideQuery })).toBeVisible();
});

test("sidebar pages reveal blocks with the project stagger", async ({
  page,
  request,
}, info) => {
  await command(request, "create_workspace", {
    name: `Sidebar transition ${info.project.name}`,
  });
  await command(request, "save_project", { name: "First transition project" });
  await command(request, "save_project", { name: "Second transition project" });
  await page.addInitScript(() => {
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (keyframes, options) {
      const animation = animate.call(this, keyframes, options);
      if (
        this.closest(".content") &&
        Array.isArray(keyframes) &&
        keyframes[0]?.translate === "0 8px" &&
        typeof options === "object" &&
        options.duration === 210 &&
        (options.delay === 0 || options.delay === 90)
      ) {
        const root = document.documentElement;
        const counter = options.delay === 0 ? "pageReveals" : "pageStaggers";
        root.dataset[counter] = String(Number(root.dataset[counter] ?? 0) + 1);
      }
      return animation;
    };
  });
  await page.goto("/");

  const root = page.locator("html");
  const sidebar = page.getByRole("navigation", {
    name: "Navigation",
    exact: true,
  });
  const preferences = page.getByRole("navigation", {
    name: "Preferences",
    exact: true,
  });
  let reveals = 0;
  let staggers = 0;
  const expectReveal = async (staggered = true) => {
    await expect(root).toHaveAttribute("data-page-reveals", String(++reveals));
    if (staggered) staggers++;
    await expect(root).toHaveAttribute("data-page-staggers", String(staggers));
  };
  await expectReveal();
  for (const name of [
    "Second transition project",
    "Overview",
    "Archive",
    "Vaults",
    "Agents",
    "First transition project",
  ]) {
    const item = sidebar.getByRole("button", { name, exact: true });
    await item.click();
    await expect(item).toHaveAttribute("aria-current", "page");
    await expectReveal(!["Archive", "Vaults", "Agents"].includes(name));
    if (["Archive", "Vaults", "Agents"].includes(name)) {
      await expect(
        page.getByRole("navigation", { name: "Local" }),
      ).toContainText(name);
      await expect(
        page.getByRole("heading", { name, exact: true }),
      ).toHaveCount(0);
    }
  }
  await page.keyboard.press("ControlOrMeta+Alt+1");
  const overview = sidebar.getByRole("button", {
    name: "Overview",
    exact: true,
  });
  await expect(overview).toHaveAttribute("aria-current", "page");
  await expectReveal();
  await sidebar
    .getByRole("button", { name: "Preferences", exact: true })
    .click();
  await expect(preferences).toBeVisible();
  await expectReveal();

  const cards = preferences.getByRole("button", { name: "Task cards" });
  await cards.click();
  await expect(cards).toHaveAttribute("aria-current", "page");
  await expectReveal();

  await page.emulateMedia({ reducedMotion: "reduce" });
  const general = preferences.getByRole("button", { name: "General" });
  await general.click();
  await expect(general).toHaveAttribute("aria-current", "page");
  await expect(root).toHaveAttribute("data-page-reveals", String(reveals));
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(overview).toHaveAttribute("aria-current", "page");
});

test("topbar controls enter and exit while destination titles roll", async ({
  page,
  request,
}) => {
  await command(request, "create_workspace", { name: "Topbar motion" });
  await command(request, "save_project", { name: "Topbar motion project" });
  await page.addInitScript(() => {
    document.addEventListener("animationstart", ({ animationName }) => {
      if (animationName.startsWith("topbar-controls-")) {
        const root = document.documentElement;
        root.dataset[
          animationName.endsWith("-in") ? "controlsIn" : "controlsOut"
        ] = "true";
      }
      if (animationName.startsWith("topbar-crumb-")) {
        document.documentElement.dataset.crumbMotion = animationName;
      }
    });
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (keyframes, options) {
      const root = document.documentElement;
      if (
        this.classList.contains("topbar-title-column") &&
        Array.isArray(keyframes)
      ) {
        const delta =
          parseFloat(String(keyframes[1].width)) -
          parseFloat(String(keyframes[0].width));
        root.dataset.titleWidth = String(
          Number(root.dataset.titleWidth ?? 0) + delta,
        );
      } else if (
        this.classList.contains("topbar-title-letter") &&
        !this.classList.contains("outgoing") &&
        Array.isArray(keyframes) &&
        /^translateY\([\d.]+px\)$/.test(String(keyframes[0].transform))
      ) {
        document.documentElement.dataset.titleRoll = String(
          keyframes[0].transform,
        );
        root.dataset.rollingLetters =
          (root.dataset.rollingLetters ?? "") + this.textContent;
      }
      return animate.call(this, keyframes, options);
    };
  });
  await page.goto("/");
  const root = page.locator("html");
  const header = page.locator(".topbar");
  const destination = (name: string) =>
    page.locator(".sidebar").getByRole("button", { name, exact: true });
  const title = header.locator(
    "[aria-current=page] .topbar-title > span:first-child",
  );
  const overviewFilters = header.getByRole("group", {
    name: "Overview filters",
  });
  const vaultTabs = header.getByRole("radiogroup", { name: "Vault view" });
  const projectTabs = header.getByRole("radiogroup", { name: "Project view" });
  const finishTransition = () =>
    expect
      .poll(() =>
        root.evaluate((html) => html.matches(":active-view-transition")),
      )
      .toBe(false);

  await destination("Topbar motion project").click();
  await expect(projectTabs).toBeVisible();
  await finishTransition();
  await root.evaluate((html) => {
    delete html.dataset.controlsIn;
    delete html.dataset.controlsOut;
    delete html.dataset.titleWidth;
  });
  await destination("Overview").click();
  await expect(overviewFilters).toBeVisible();
  await expect(root).toHaveAttribute("data-controls-in", "true");
  await finishTransition();
  await root.evaluate((html) => {
    delete html.dataset.controlsIn;
    delete html.dataset.titleWidth;
  });

  await destination("Vaults").click();
  await expect(vaultTabs).toBeVisible();
  await expect(overviewFilters).toHaveCount(0);
  await expect(title).toHaveText("Vaults");
  await expect(root).toHaveAttribute("data-controls-in", "true");
  await expect(root).toHaveAttribute("data-controls-out", "true");
  expect(Number(await root.getAttribute("data-title-width"))).toBeLessThan(0);
  await finishTransition();
  await root.evaluate((html) => {
    delete html.dataset.controlsOut;
    delete html.dataset.titleWidth;
  });

  await header.getByRole("button", { name: "Back", exact: true }).click();
  await expect(overviewFilters).toBeVisible();
  await expect(vaultTabs).toHaveCount(0);
  await expect(root).toHaveAttribute("data-controls-out", "true");
  expect(Number(await root.getAttribute("data-title-width"))).toBeGreaterThan(
    0,
  );
  await finishTransition();

  await root.evaluate((html) => delete html.dataset.controlsIn);
  await destination("Topbar motion project").click();
  await expect(projectTabs).toBeVisible();
  await expect(root).toHaveAttribute("data-controls-in", "true");
  await finishTransition();
  const boardFormats = header.locator(".board-format-tabs");
  const projectIdentity = header.locator(".project-crumb > .topbar-title");
  const projectMark = header.locator(".project-crumb > .project-mark");
  for (const part of [projectIdentity, projectMark]) {
    await part.evaluate((node) =>
      node.setAttribute("data-original-project-crumb", ""),
    );
  }
  await projectTabs
    .getByRole("radio", { name: "History", exact: true })
    .click();
  await expect(
    projectTabs.getByRole("radio", { name: "History", exact: true }),
  ).toHaveAttribute("aria-checked", "true");
  await finishTransition();
  await root.evaluate((html) => {
    delete html.dataset.controlsIn;
    delete html.dataset.crumbMotion;
  });
  await projectTabs.getByRole("radio", { name: "Board", exact: true }).click();
  await expect(boardFormats).toBeVisible();
  await expect(header.locator(".goal-crumb")).toBeVisible();
  for (const part of [projectIdentity, projectMark]) {
    await expect(part).toHaveAttribute("data-original-project-crumb", "");
  }
  await expect(root).toHaveAttribute("data-controls-in", "true");
  await expect(root).toHaveAttribute("data-crumb-motion", "topbar-crumb-in");
  await finishTransition();
  const goalButton = header.locator(".goal-crumb");
  await goalButton.click();
  const goalMenu = page.getByRole("menu", { name: "Goal", exact: true });
  await expect(goalMenu).toBeVisible();
  const projectBounds = (await header.locator(".project-crumb").boundingBox())!;
  await expect
    .poll(async () => {
      const menuBounds = (await goalMenu.boundingBox())!;
      return Math.round(menuBounds.x - projectBounds.x);
    })
    .toBe(0);
  await page.keyboard.press("Escape");
  await expect(goalMenu).toHaveCount(0);
  await expect(goalButton).toBeFocused();
  await root.evaluate((html) => {
    delete html.dataset.controlsOut;
    delete html.dataset.crumbMotion;
  });
  await projectTabs
    .getByRole("radio", { name: "History", exact: true })
    .click();
  await expect(boardFormats).toHaveCount(0);
  await expect(header.locator(".goal-crumb")).toHaveCount(0);
  for (const part of [projectIdentity, projectMark]) {
    await expect(part).toHaveAttribute("data-original-project-crumb", "");
  }
  await expect(root).toHaveAttribute("data-controls-out", "true");
  await expect(root).toHaveAttribute("data-crumb-motion", "topbar-crumb-out");
  await finishTransition();

  await page.addStyleTag({
    content: ".topbar-title { font-family: monospace; }",
  });
  await destination("Vaults").click();
  await expect(title).toHaveText("Vaults");
  await finishTransition();
  await expect(header.locator(".topbar-title-column.rolling")).toHaveCount(0);
  await root.evaluate((html) => {
    delete html.dataset.titleRoll;
    delete html.dataset.titleWidth;
    delete html.dataset.rollingLetters;
  });
  await destination("Agents").click();
  await expect(title).toHaveText("Agents");
  await expect(root).toHaveAttribute("data-title-roll", /^translateY\(/);
  await expect(root).toHaveAttribute("data-rolling-letters", "Agen");
  await expect(root).not.toHaveAttribute("data-title-width");
  await finishTransition();

  await destination("Overview").click();
  await expect(title).toHaveText("Overview");
  await destination("Archive").dispatchEvent("click");
  await expect(title).toHaveText("Archive");
  await expect(header.locator(".topbar-title-letter.outgoing")).toHaveCount(0);
  await expect(
    header.locator("[aria-current=page] .topbar-title-reels"),
  ).toHaveText("Archive");

  await page.emulateMedia({ reducedMotion: "reduce" });
  await root.evaluate((html) => {
    delete html.dataset.controlsIn;
    delete html.dataset.titleRoll;
    delete html.dataset.titleWidth;
  });
  await destination("Vaults").click();
  await expect(vaultTabs).toBeVisible();
  await expect(title).toHaveText("Vaults");
  await expect(root).not.toHaveAttribute("data-controls-in");
  await expect(root).not.toHaveAttribute("data-title-roll");
  await expect(root).not.toHaveAttribute("data-title-width");
});

test("project and vault tabs slide and Alt-drag follows project tabs and sidebar", async ({
  page,
  request,
}, info) => {
  await command(request, "create_workspace", {
    name: `Project tabs ${info.project.name}`,
  });
  const { home } = JSON.parse(
    await readFile("../.trama-local/e2e-state.json", "utf8"),
  );
  await command(request, "save_project", {
    name: "Project with sliding tabs",
    documentsFolder: home,
  });
  await command(request, "save_project", { name: "Second sliding project" });
  await page.addInitScript(() => {
    document.addEventListener("animationstart", (event) => {
      if (!["tab-slide-in", "tab-slide-out"].includes(event.animationName))
        return;
      const root = document.documentElement;
      const direction = root.matches(
        ":active-view-transition-type(tab-slide-forward)",
      )
        ? "forward"
        : "back";
      const key =
        event.animationName === "tab-slide-in" ? "tabEntry" : "tabExit";
      root.dataset[key] = direction;
      const group = getComputedStyle(
        root,
        event.pseudoElement.replace(/-(old|new)\(/, "-group("),
      );
      const image = getComputedStyle(root, event.pseudoElement);
      const bodyHeight = document
        .querySelector(".project-body")!
        .getBoundingClientRect().height;
      root.dataset[`${key}Geometry`] = String(
        group.animationName === "none" &&
          image.objectFit === "none" &&
          Math.abs(parseFloat(group.height) - bodyHeight) < 1,
      );
    });
  });
  await page.goto("/");
  await openProject(page, "Project with sliding tabs");
  const root = page.locator("html");
  const supported = await root.evaluate(() =>
    CSS.supports("selector(:active-view-transition-type(tab-slide-forward))"),
  );
  const waitForTransition = () =>
    expect
      .poll(() =>
        root.evaluate((html) => html.matches(":active-view-transition")),
      )
      .toBe(false);
  const expectSlide = async (direction: string) => {
    if (!supported) return;
    await expect(root).toHaveAttribute("data-tab-entry", direction);
    await expect(root).toHaveAttribute("data-tab-exit", direction);
    await expect(root).toHaveAttribute("data-tab-entry-geometry", "true");
    await expect(root).toHaveAttribute("data-tab-exit-geometry", "true");
    await waitForTransition();
    await root.evaluate((html) => {
      delete html.dataset.tabEntry;
      delete html.dataset.tabExit;
      delete html.dataset.tabEntryGeometry;
      delete html.dataset.tabExitGeometry;
    });
  };
  const tab = (name: string) =>
    page
      .getByLabel("Project view", { exact: true })
      .getByRole("radio", { name, exact: true });
  await expect(tab("Home")).toHaveAttribute("aria-checked", "true");
  // Raw mouse events can hit the outgoing page while WebKit is still transitioning.
  if (supported) await waitForTransition();
  const bounds = await page.locator(".project-page").boundingBox();
  expect(bounds).not.toBeNull();
  const { x, y, width, height } = bounds!;
  const dragFrom = async (x: number, y: number, dx: number, dy: number) => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 6 });
    await page.mouse.up();
  };
  const drag = (distance: number) =>
    dragFrom(x + width * 0.75, y + height - 26, -distance, 0);
  await drag(125);
  await expect(tab("Home")).toHaveAttribute("aria-checked", "true");
  const taskPreview = page.getByRole("button", {
    name: "Tasks without a goal",
    exact: true,
  });
  await taskPreview.click({ trial: true });
  const previewBounds = (await taskPreview.boundingBox())!;
  const previewX = previewBounds.x + previewBounds.width - 20;
  const previewY = previewBounds.y + previewBounds.height / 2;
  await page.keyboard.down("Alt");
  await dragFrom(previewX, previewY, -25, 0);
  await expect(tab("Home")).toHaveAttribute("aria-checked", "true");
  await dragFrom(previewX, previewY, -125, 0);
  await page.keyboard.up("Alt");
  await expect(tab("Board")).toHaveAttribute("aria-checked", "true");
  await expectSlide("forward");

  await tab("Home").click();
  await expect(tab("Home")).toHaveAttribute("aria-checked", "true");
  await expectSlide("back");
  await tab("History").click();
  await expect(tab("History")).toHaveAttribute("aria-checked", "true");
  await expectSlide("forward");
  await tab("Notes").click();
  await expect(tab("Notes")).toHaveAttribute("aria-checked", "true");
  await expectSlide("forward");
  await expect(page.locator(".window-body")).not.toHaveClass(/sidebar-hidden/);
  await page
    .getByRole("button", { name: "Collapse sidebar", exact: true })
    .click();
  await expect(page.locator(".window-body")).toHaveClass(/sidebar-hidden/);
  await tab("Home").click();
  await expect(tab("Home")).toHaveAttribute("aria-checked", "true");
  await expectSlide("back");
  await expect(page.locator(".window-body")).toHaveClass(/sidebar-hidden/);
  await page
    .getByRole("button", { name: "Expand sidebar", exact: true })
    .click();
  await expect(page.locator(".window-body")).not.toHaveClass(/sidebar-hidden/);
  await tab("Notes").click();
  await expect(tab("Notes")).toHaveAttribute("aria-checked", "true");
  await expectSlide("forward");
  await expect(page.locator(".window-body")).not.toHaveClass(/sidebar-hidden/);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await tab("Home").click();
  await expect(tab("Home")).toHaveAttribute("aria-checked", "true");
  await expect(root).not.toHaveAttribute("data-tab-entry");
  await expect(root).not.toHaveAttribute("data-tab-exit");

  const sidebar = page.getByRole("navigation", { name: "Navigation" });
  const sidebarItem = (name: string) =>
    sidebar.getByRole("button", { name, exact: true });
  const verticalDrag = async (dy: number) => {
    const bounds = (await page.locator(".project-body .page").boundingBox())!;
    await dragFrom(bounds.x + 10, bounds.y + bounds.height / 2, 0, dy);
  };
  await verticalDrag(120);
  await expect(sidebarItem("Project with sliding tabs")).toHaveAttribute(
    "aria-current",
    "page",
  );
  await page.keyboard.down("Alt");
  const projectBounds = (await sidebarItem(
    "Project with sliding tabs",
  ).boundingBox())!;
  await dragFrom(
    projectBounds.x + projectBounds.width / 2,
    projectBounds.y + projectBounds.height / 2,
    0,
    -120,
  );
  await expect(sidebarItem("Second sliding project")).toHaveAttribute(
    "aria-current",
    "page",
  );
  await verticalDrag(120);
  await expect(sidebarItem("Project with sliding tabs")).toHaveAttribute(
    "aria-current",
    "page",
  );
  await verticalDrag(120);
  await expect(sidebarItem("Agents")).toHaveAttribute("aria-current", "page");
  await verticalDrag(-120);
  await page.keyboard.up("Alt");
  await expect(sidebarItem("Project with sliding tabs")).toHaveAttribute(
    "aria-current",
    "page",
  );

  await sidebarItem("Vaults").click();
  const vaultTab = (name: string) =>
    page
      .getByLabel("Vault view", { exact: true })
      .getByRole("radio", { name, exact: true });
  const vaultSearch = page.getByRole("searchbox", {
    name: "Search all vaults",
  });
  await expect(vaultTab("Notes")).toHaveAttribute("aria-checked", "true");
  await vaultSearch.fill("guide");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const vaultBounds = (await page.locator(".vaults-page").boundingBox())!;
  const dragVault = (dx: number) =>
    dragFrom(
      vaultBounds.x + vaultBounds.width / 2,
      vaultBounds.y + vaultBounds.height - 26,
      dx,
      0,
    );
  await dragVault(-125);
  await expect(vaultTab("Notes")).toHaveAttribute("aria-checked", "true");
  await page.keyboard.down("Alt");
  await dragVault(-125);
  await expect(
    page.getByRole("region", { name: "Vault folders" }),
  ).toBeVisible();
  await expectSlide("forward");
  await dragVault(125);
  await page.keyboard.up("Alt");
  await expect(vaultSearch).toHaveValue("guide");
  await expectSlide("back");

  await page.emulateMedia({ reducedMotion: "reduce" });
  await vaultTab("Folders").click();
  await expect(vaultTab("Folders")).toHaveAttribute("aria-checked", "true");
  await expect(root).not.toHaveAttribute("data-tab-entry");
  await expect(root).not.toHaveAttribute("data-tab-exit");
});

test("navigation preferences resolve scroll conflicts and keep one switch per swipe", async ({
  page,
  request,
}, info) => {
  await command(request, "create_workspace", {
    name: `Navigation ${info.project.name}`,
  });
  await command(request, "save_project", { name: "First navigation project" });
  await command(request, "save_project", { name: "Second navigation project" });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await openProject(page, "First navigation project");
  const tab = (name: string) =>
    page
      .getByLabel("Project view", { exact: true })
      .getByRole("radio", { name, exact: true });
  await expect(tab("Home")).toHaveAttribute("aria-checked", "true");
  const wheel = (deltaX: number, deltaY: number, altKey = true) =>
    page.locator(".project-body > .content").dispatchEvent("wheel", {
      altKey,
      deltaX,
      deltaY,
      bubbles: true,
      cancelable: true,
    });
  await wheel(0, -90);
  await expect(tab("Board")).toHaveAttribute("aria-checked", "true");
  const sidebar = page.getByRole("navigation", {
    name: "Navigation",
    exact: true,
  });
  await sidebar
    .getByRole("button", { name: "Preferences", exact: true })
    .click();
  await page
    .getByRole("navigation", { name: "Preferences" })
    .getByRole("button", { name: "Navigation", exact: true })
    .click();
  const gesture = page.getByRole("combobox", { name: "Navigation gesture" });
  const selectSwipe = async () => {
    await gesture.click();
    await page
      .getByRole("option", { name: "Two-finger swipe", exact: true })
      .click();
  };
  await expect(gesture).toHaveText("Click and drag");
  await page.screenshot({
    path: info.outputPath("navigation-preferences.png"),
  });
  await selectSwipe();
  await expect(gesture).toHaveText("Click and drag");
  await expect(page.getByRole("alert")).toHaveText(/Choose a different key/);

  const boardKey = page.getByRole("combobox", {
    name: "Scroll to open or close the board",
  });
  await boardKey.click();
  await page.getByRole("option", { name: "Off", exact: true }).click();
  await selectSwipe();
  await expect(gesture).toHaveText("Two-finger swipe");
  await page.reload();
  await openProject(page, "First navigation project");

  await expect(tab("Home")).toHaveAttribute("aria-checked", "true");
  const bounds = (await page.locator(".project-page").boundingBox())!;
  const x = bounds.x + bounds.width * 0.75;
  const y = bounds.y + bounds.height - 26;
  await page.mouse.move(x, y);
  await page.keyboard.down("Alt");
  await page.mouse.down();
  await page.mouse.move(x - 125, y, { steps: 6 });
  await page.mouse.up();
  await page.keyboard.up("Alt");
  await expect(tab("Home")).toHaveAttribute("aria-checked", "true");
  await wheel(90, 0);
  await expect(tab("Board")).toHaveAttribute("aria-checked", "true");
  await wheel(90, 0);
  await expect(tab("Board")).toHaveAttribute("aria-checked", "true");
  await wheel(0, 12, false);
  await wheel(0, 90);
  await expect(
    sidebar.getByRole("button", { name: "Second navigation project" }),
  ).toHaveAttribute("aria-current", "page");

  const overview = sidebar.getByRole("button", {
    name: "Overview",
    exact: true,
  });
  const archive = sidebar.getByRole("button", { name: "Archive", exact: true });
  await overview.click();
  await wheel(0, 12, false);
  await page.locator(".project-body > .content").evaluate((content) => {
    for (const deltaY of [-90, -90, 90]) {
      content.dispatchEvent(
        new WheelEvent("wheel", {
          deltaY,
          altKey: true,
          bubbles: true,
          cancelable: true,
        }),
      );
    }
  });
  await expect(archive).toHaveAttribute("aria-current", "page");
  await wheel(0, -90);
  await expect(overview).toHaveAttribute("aria-current", "page");
  await wheel(0, -90);
  await wheel(0, 90);
  await expect(archive).toHaveAttribute("aria-current", "page");

  await sidebar.getByRole("button", { name: "Vaults", exact: true }).click();
  const vaultTab = (name: string) =>
    page
      .getByLabel("Vault view", { exact: true })
      .getByRole("radio", { name, exact: true });
  await wheel(90, 0, false);
  await expect(vaultTab("Notes")).toHaveAttribute("aria-checked", "true");
  await wheel(90, 0);
  await expect(vaultTab("Folders")).toHaveAttribute("aria-checked", "true");
  await wheel(90, 0);
  await expect(vaultTab("Folders")).toHaveAttribute("aria-checked", "true");
  await wheel(-90, 0);
  await expect(vaultTab("Notes")).toHaveAttribute("aria-checked", "true");
});

test("workspace, board, goals, transfer and note conflicts persist through the real backend", async ({
  page,
  request,
}, info) => {
  const { home } = JSON.parse(
    await readFile("../.trama-local/e2e-state.json", "utf8"),
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const run = `${info.project.name}-${info.repeatEachIndex}-${Date.now()}`;
  const name = `Flow ${run}`;
  await page.goto("/");
  await page.getByRole("button", { name: /^Workspace:/ }).click();
  await page
    .getByRole("menuitem", { name: "New workspace…", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByLabel("Workspace name", { exact: true })
    .fill(name);
  await Promise.all([
    page.waitForEvent("load"),
    page
      .getByRole("dialog")
      .getByRole("button", { name: "Create workspace", exact: true })
      .click(),
  ]);
  await expect(
    page.getByRole("button", { name: `Workspace: ${name}`, exact: true }),
  ).toBeVisible();
  const spaces = await command<Workspaces>(request, "list_workspaces");
  // Created in a folder of its own inside Trama's, named by an id.
  expect(spaces.active.startsWith(join(home, "Workspaces"))).toBeTruthy();
  expect(spaces.active.endsWith("workspace.sqlite")).toBeTruthy();
  await page
    .getByRole("button", { name: "Add project", exact: true })
    .first()
    .click();
  await page.getByLabel("Project name", { exact: true }).fill("Flow Project");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Create project", exact: true })
    .click();
  await showGoals(page);
  await page.getByRole("button", { name: "Create goal", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByLabel("Name", { exact: true })
    .fill("Release test");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Create goal", exact: true })
    .click();
  for (const title of ["First task", "Second task"]) {
    await page.getByRole("button", { name: "Create", exact: true }).click();
    await page.getByRole("menuitem", { name: /^New task/ }).click();
    await page
      .getByLabel("What needs to be done?", { exact: true })
      .fill(title);
    await page
      .getByRole("dialog")
      .getByRole("combobox", { name: "Goal", exact: true })
      .click();
    await page
      .getByRole("option", { name: "Release test", exact: true })
      .click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Create task", exact: true })
      .click();
  }
  await showGoals(page);
  await page
    .getByRole("region", { name: "Goals", exact: true })
    .getByRole("button", { name: /Release test/ })
    .click();
  const cards = page.locator(".goal-board-surface .card[data-task-id]");
  await expect(cards).toHaveCount(2);
  await cards.filter({ hasText: "First task" }).click();
  await page.getByRole("combobox", { name: "Status", exact: true }).click();
  await page.getByRole("option", { name: "Working", exact: true }).click();
  await page
    .getByRole("button", { name: "Close task", exact: true })
    .last()
    .click();
  await page.reload();
  await openProject(page, "Flow Project");
  await openBoard(page);
  let data = await command<Snapshot>(request, "load_snapshot");
  expect(data.tasks.find((t) => t.title === "First task")?.status).toBe(
    "inProgress",
  );
  expect(data.goals[0].name).toBe("Release test");
  expect(data.tasks.every((t) => t.goalId === data.goals[0].id)).toBe(true);
  // Keyboard pickup and drop must persist order without relying on drag coordinates.
  const second = page
    .locator("[data-task-id]")
    .filter({ hasText: "Second task" });
  await second.focus();
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Space");
  await page.reload();
  await openProject(page, "Flow Project");
  await openBoard(page);
  data = await command<Snapshot>(request, "load_snapshot");
  expect(data.tasks.find((t) => t.title === "Second task")?.status).toBe(
    "inProgress",
  );
  expect(
    data.tasks
      .filter((t) => t.status === "inProgress")
      .sort((a, b) => a.position - b.position)
      .map((t) => t.title),
  ).toEqual(["Second task", "First task"]);
  const dragged = page
    .locator(".card[data-task-id]")
    .filter({ hasText: "First task" });
  const reviewColumn = page.locator(".column").filter({
    has: page.getByRole("heading", { name: "In review", exact: true }),
  });
  const workingColumn = page.getByRole("region", {
    name: "Working",
    exact: true,
  });
  const workingCards = workingColumn.locator(".card[data-task-id]");
  const reviewCard = reviewColumn
    .locator(".card[data-task-id]")
    .filter({ hasText: "First task" });
  const draggedId = data.tasks.find((task) => task.title === "First task")!.id;
  let rejectMove = true;
  let releaseMove!: () => void;
  const moveGate = new Promise<void>((resolve) => {
    releaseMove = resolve;
  });
  await page.route("**/api/command", async (route) => {
    const { command: action, args } = route.request().postDataJSON();
    if (
      action === "move_flow_task" &&
      args.taskId === draggedId &&
      rejectMove
    ) {
      expect(args.stageId).toBe(
        data.flowStages?.find((stage) => stage.status === "review")?.id,
      );
      rejectMove = false;
      await moveGate;
      await route.fulfill({ json: { error: "Simulated move error" } });
      return;
    }
    await route.continue();
  });
  async function dragToReview() {
    const from = (await dragged.boundingBox())!;
    const to = (await reviewColumn.locator(".column-body").boundingBox())!;
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(
      from.x + from.width / 2 + 12,
      from.y + from.height / 2,
      {
        steps: 3,
      },
    );
    await expect(page.locator(".drag-overlay")).toBeVisible();
    await page.mouse.move(to.x + to.width / 2, to.y + 30, { steps: 15 });
    await expect(reviewColumn.locator(".drop-slot")).toBeVisible();
    await page.mouse.up();
  }

  try {
    await dragToReview();
    await expect(reviewColumn.locator(".drop-slot")).toBeVisible();
  } finally {
    releaseMove();
  }
  await expect(page.getByRole("alert")).toContainText("Simulated move error");
  await expect(reviewColumn.locator(".drop-slot")).toHaveCount(0);
  await expect(reviewCard).toHaveCount(0);
  await expect(workingCards).toHaveText([/Second task/, /First task/]);
  const persisted = await command<Snapshot>(request, "load_snapshot");
  const placements = ({ tasks }: Snapshot) =>
    tasks.map(({ id, status, position, flowStageId }) => [
      id,
      status,
      position,
      flowStageId,
    ]);
  expect(placements(persisted)).toEqual(placements(data));

  await dragToReview();
  await expect
    .poll(
      async () =>
        (await command<Snapshot>(request, "load_snapshot")).tasks.find(
          (t) => t.title === "First task",
        )?.status,
    )
    .toBe("review");
  await page.reload();
  await openProject(page, "Flow Project");
  await openBoard(page);
  await expect(
    reviewColumn.locator(".card").filter({ hasText: "First task" }),
  ).toBeVisible();
  const project = data.projects[0];
  const note = join(home, `note-${run}.md`);
  await writeFile(note, "# Original\n");
  await command(request, "save_project", {
    projectId: project.id,
    name: project.name,
    documentsFolder: home,
  });
  await page.reload();
  await openProject(page, "Flow Project");
  await page.getByRole("radio", { name: "Notes", exact: true }).click();
  await page.getByRole("button", { name: `note-${run}`, exact: true }).click();
  await page.getByRole("button", { name: /^Edit / }).click();
  const editor = page.getByRole("textbox", { name: "Note text in Markdown" });
  await expect(editor).toBeVisible();
  await editor.click();
  await editor.press("ControlOrMeta+a");
  await page.keyboard.insertText("# My unsaved change\n");
  await expect(editor).toHaveValue("# My unsaved change\n");
  await writeFile(note, "# External change\n");
  await expect(
    page.getByText(
      "This note was changed outside Trama while you were editing.",
    ),
  ).toBeVisible();
  await expect(editor).toHaveValue("# My unsaved change\n");
  expect(await readFile(note, "utf8")).toBe("# External change\n");
  await page
    .getByRole("button", { name: "Discard and reload", exact: true })
    .click();
  await expect(editor).toHaveValue("# External change\n");
  let rejectSave = true;
  await page.route("**/api/command", async (route) => {
    const { command: action, args } = route.request().postDataJSON();
    if (
      action === "write_document" &&
      args.path === `note-${run}.md` &&
      rejectSave
    ) {
      rejectSave = false;
      await route.fulfill({ json: { error: "Simulated save error" } });
      return;
    }
    await route.continue();
  });
  await editor.fill("# Saved edit\n");
  await expect(
    page.getByText("Couldn't save: Simulated save error"),
  ).toBeVisible();
  await expect(editor).toHaveValue("# Saved edit\n");
  expect(await readFile(note, "utf8")).toBe("# External change\n");
  await page.getByRole("button", { name: "Try again", exact: true }).click();
  await expect.poll(() => readFile(note, "utf8")).toBe("# Saved edit\n");
  await expect(
    page.getByText("Couldn't save: Simulated save error"),
  ).toBeHidden();

  await writeFile(note, "# Another external change\n");
  await editor.fill("# Keep this draft\n");
  await expect(
    page.getByRole("button", { name: "Keep my text" }),
  ).toBeVisible();
  await expect(editor).toHaveValue("# Keep this draft\n");
  expect(await readFile(note, "utf8")).toBe("# Another external change\n");
  await page.getByRole("button", { name: "Keep my text", exact: true }).click();
  await expect.poll(() => readFile(note, "utf8")).toBe("# Keep this draft\n");
  await openBoard(page);
  for (const title of ["First task", "Second task"]) {
    await page
      .locator(".card[data-task-id]")
      .filter({ hasText: title })
      .click();
    await page.getByRole("combobox", { name: "Status", exact: true }).click();
    await page.getByRole("option", { name: "Done", exact: true }).click();
    await page
      .getByRole("button", { name: "Close task", exact: true })
      .last()
      .click();
  }
  await showGoals(page);
  await page
    .locator(`[data-goal-thumbnail="${data.goals[0].id}"]`)
    .click({ button: "right" });
  await page
    .getByRole("menuitem", { name: "Conclude goal…", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Conclude goal", exact: true })
    .click();
  const concludedGoal = page
    .getByRole("region", { name: "Recently delivered", exact: true })
    .getByRole("button", { name: /Release test/ });
  await concludedGoal.click({ button: "right" });
  await page
    .getByRole("menuitem", { name: "Reopen goal", exact: true })
    .click();
  await page
    .getByRole("dialog", { name: "Reopen goal?", exact: true })
    .getByRole("button", { name: "Just reopen", exact: true })
    .click();
  await expect(
    page.getByRole("region", { name: "Recently delivered" }),
  ).toHaveCount(0);
  data = await command<Snapshot>(request, "load_snapshot");
  expect(data.goals[0].completedAt).toBeNull();
  expect(data.tasks.every((task) => task.status === "done")).toBe(true);
  const source = spaces.active;
  const destination = await command<Workspaces>(request, "create_workspace", {
    name: `Destination ${run}`,
  });
  await command(request, "switch_workspace", { path: source });
  await page.reload();
  await page
    .getByRole("navigation", { name: "Navigation", exact: true })
    .getByRole("button", { name: /^Flow Project/ })
    .click({ button: "right" });
  await page
    .getByRole("menuitem", { name: "Move to another workspace…", exact: true })
    .click();
  await page
    .getByRole("radio", {
      name: `Destination ${run}`,
      exact: true,
    })
    .click();
  await page.getByRole("button", { name: "Move project", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(
    (await command<Snapshot>(request, "load_snapshot")).projects,
  ).toHaveLength(0);
  await page.getByRole("button", { name: /^Workspace:/ }).click();
  await Promise.all([
    page.waitForEvent("load"),
    page
      .getByRole("menuitemradio", {
        name: `Destination ${run}`,
        exact: true,
      })
      .click(),
  ]);
  await expect(
    page.getByRole("button", {
      name: `Workspace: Destination ${run}`,
      exact: true,
    }),
  ).toBeVisible();
  const moved = await command<Snapshot>(request, "load_snapshot");
  expect(moved.tasks.map((t) => t.title).sort()).toEqual([
    "First task",
    "Second task",
  ]);
  expect(moved.goals[0].name).toBe("Release test");
  expect(moved.projects[0].id).toBe(project.id);
  expect(
    moved.tasks.map((t) => [t.id, t.position, t.status, t.goalId]),
  ).toEqual(data.tasks.map((t) => [t.id, t.position, t.status, t.goalId]));
  await page.getByRole("button", { name: "Preferences", exact: true }).click();
  await openWorkspaceActions(page, name);
  await selectWorkspaceAction(page, name, "Remove from list…");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Remove from list", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await access(source);
  expect(
    (await command<Workspaces>(request, "list_workspaces")).workspaces.some(
      (w) => w.path === source,
    ),
  ).toBe(false);
  // Its file is a workspace.sqlite, which names nothing, so reopening it needs the name.
  expect(
    (
      await (
        await request.post("/api/command", {
          data: { command: "open_workspace", args: { path: source } },
        })
      ).json()
    ).error,
  ).toBe("The workspace needs a name.");
  await command(request, "open_workspace", { path: source, name });
  await command(request, "switch_workspace", { path: destination.active });
  await page.reload();
  await page.getByRole("button", { name: "Preferences", exact: true }).click();
  await openWorkspaceActions(page, name);
  await selectWorkspaceAction(page, name, "Delete…");
  await expect(
    page.getByRole("button", { name: "Delete workspace", exact: true }),
  ).toBeDisabled();
  await page.getByRole("dialog").getByRole("textbox").fill(name);
  await page
    .getByRole("button", { name: "Delete workspace", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect
    .poll(async () => {
      try {
        await access(source);
        return true;
      } catch {
        return false;
      }
    })
    .toBe(false);

  await openWorkspaceActions(page, `Destination ${run}`);
  await selectWorkspaceAction(page, `Destination ${run}`, "Remove from list…");
  await Promise.all([
    page.waitForEvent("load"),
    page
      .getByRole("dialog")
      .getByRole("button", { name: "Remove from list", exact: true })
      .click(),
  ]);
  await access(destination.active);
  expect(
    (await command<Workspaces>(request, "list_workspaces")).active,
  ).not.toBe(destination.active);
  await command(request, "open_workspace", {
    path: destination.active,
    name: `Destination ${run}`,
  });
  await page.reload();
  await page.getByRole("button", { name: "Preferences", exact: true }).click();
  await openWorkspaceActions(page, `Destination ${run}`);
  await selectWorkspaceAction(page, `Destination ${run}`, "Delete…");
  await page
    .getByRole("dialog")
    .getByRole("textbox")
    .fill(`Destination ${run}`);
  await Promise.all([
    page.waitForEvent("load"),
    page.getByRole("button", { name: "Delete workspace", exact: true }).click(),
  ]);
  expect(
    (await command<Workspaces>(request, "list_workspaces")).active,
  ).not.toBe(destination.active);
  await expect(access(destination.active)).rejects.toThrow();
});

/** Presses on the element and moves to the target in steps, as a person drags. */
test("card drags scroll at the board edges and keep the viewport on release", async ({
  page,
  request,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await command(request, "create_workspace", { name: `Drag ${Date.now()}` });
  const project = await command<{ id: string }>(request, "save_project", {
    projectId: null,
    name: "Wide Board",
    repositoryPath: null,
    color: 0,
    documentsFolder: null,
  });
  for (const name of ["Review A", "Review B", "Review C", "Review D"])
    await command(request, "save_flow_stage", {
      projectId: project.id,
      stageId: null,
      name,
      status: "review",
    });
  const category = (await command<Snapshot>(request, "load_snapshot"))
    .categories[0].name;
  await command(request, "save_task", {
    taskId: null,
    input: {
      projectId: project.id,
      title: "Scroll with me",
      details: "",
      category,
      assignee: "user",
      status: "todo",
      goalId: null,
    },
  });
  await page.goto("/");
  await openProject(page, "Wide Board");
  await openBoard(page);

  const board = page.getByRole("main").locator(".board");
  const scrollLeft = () => board.evaluate((node) => node.scrollLeft);
  const bounds = (await board.boundingBox())!;
  const card = board
    .locator(".card[data-task-id]")
    .filter({ hasText: "Scroll with me" });
  const source = (await card.boundingBox())!;
  const y = source.y + source.height / 2;
  const rightEdge = bounds.x + bounds.width - 8;
  async function scrollToRightEdge() {
    await board.evaluate((node) => {
      node.scrollLeft = 0;
    });
    await card.click({ trial: true });
    await page.mouse.move(source.x + source.width / 2, y);
    await page.mouse.down();
    await page.mouse.move(source.x + source.width / 2 + 20, y, { steps: 4 });
    await expect(page.locator(".drag-overlay")).toBeVisible();
    await page.mouse.move(rightEdge, y, { steps: 12 });
    await expect.poll(scrollLeft).toBeGreaterThan(source.x + source.width);
  }

  await scrollToRightEdge();
  // Release above the lanes to cancel the move without resetting the viewport.
  await page.mouse.move(rightEdge, bounds.y - 8);
  await expect(board.locator(".drop-slot, .drop-target")).toHaveCount(0);
  await page.mouse.up();
  await expect(page.locator(".drag-overlay")).toHaveCount(0);
  await expect(
    board
      .getByRole("region", { name: "To do" })
      .getByRole("button", { name: /Scroll with me/ }),
  ).toHaveCount(1);
  await expect.poll(scrollLeft).toBeGreaterThan(source.x + source.width);

  await scrollToRightEdge();
  const rightPosition = await scrollLeft();
  await page.mouse.move(bounds.x + 8, y);
  await expect.poll(scrollLeft).toBeLessThan(rightPosition - 100);
  await page.mouse.move(rightEdge, y);
  await expect
    .poll(() =>
      board.evaluate(
        (node) => node.scrollWidth - node.clientWidth - node.scrollLeft,
      ),
    )
    .toBeLessThan(2);
  const target = board.getByRole("region", { name: "Review D" });
  const destination = (await target.boundingBox())!;
  await page.mouse.move(destination.x + destination.width / 2, y);
  await expect(target.locator(".drop-slot")).toHaveCount(1);
  const landingPosition = await scrollLeft();
  await page.mouse.up();
  await expect(page.locator(".drag-overlay")).toHaveCount(0);
  await expect(target.locator(".card[data-task-id]")).toContainText(
    "Scroll with me",
  );
  await expect.poll(scrollLeft).toBe(landingPosition);
});

test("concluding from the board and the list, and reopening from the Archive", async ({
  page,
  request,
}, info) => {
  await page.setViewportSize({ width: 1920, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const run = `${info.project.name}-${info.repeatEachIndex}-${Date.now()}`;
  await command(request, "create_workspace", { name: `Archive ${run}` });
  const project = await command<{ id: string }>(request, "save_project", {
    projectId: null,
    name: "Archive Project",
    repositoryPath: null,
    color: 0,
    documentsFolder: null,
  });
  const category = (await command<Snapshot>(request, "load_snapshot"))
    .categories[0].name;
  for (const title of ["Alpha", "Beta", "Gamma"])
    await command(request, "save_task", {
      taskId: null,
      input: {
        projectId: project.id,
        title,
        details: "",
        category,
        assignee: "user",
        status: "todo",
        agentSummary: null,
        repositoryBranch: null,
        commitHash: null,
        pullRequestUrl: null,
        pullRequestNumber: null,
        goalId: null,
      },
    });
  const status = async (title: string) =>
    (await command<Snapshot>(request, "load_snapshot")).tasks.find(
      (t) => t.title === title,
    )?.status;
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Navigation", exact: true })
    .getByRole("button", { name: /^Archive Project/ })
    .click();
  await openBoard(page);

  // Kanban: drop a card on the done column, then conclude another from its menu.
  const card = (title: string) =>
    page.locator(".card[data-task-id]").filter({ hasText: title });
  const doneColumn = page.getByRole("region", {
    name: "Delivered",
    exact: true,
  });
  const alpha = card("Alpha");
  await alpha.click({ trial: true });
  await expect(doneColumn).toBeInViewport({ ratio: 1 });
  const source = (await alpha.boundingBox())!;
  const x = source.x + source.width / 2;
  const y = source.y + source.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 12, y, { steps: 3 });
  await expect(page.locator(".drag-overlay")).toBeVisible();
  const zone = (await doneColumn.boundingBox())!;
  await page.mouse.move(zone.x + zone.width / 2, zone.y + zone.height / 2, {
    steps: 15,
  });
  await expect(doneColumn).toHaveClass(/\bdrop-target\b/);
  await page.mouse.up();
  await expect.poll(() => status("Alpha")).toBe("done");
  await expect(doneColumn.getByText("Alpha", { exact: true })).toBeVisible();
  await card("Beta").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Conclude", exact: true }).click();
  await expect.poll(() => status("Beta")).toBe("done");
  await expect(doneColumn.locator(".card[data-task-id]")).toHaveCount(2);
  await expect(doneColumn.getByText("Alpha", { exact: true })).toBeVisible();
  await expect(doneColumn.getByText("Beta", { exact: true })).toBeVisible();

  // List is selected in the project's board controls.
  await page
    .getByRole("radiogroup", { name: "Board view", exact: true })
    .getByRole("radio", { name: /^List/ })
    .click();
  const list = page.locator(".board-list");
  const grouping = page.getByRole("radiogroup", { name: "Group by" });
  const areaGroup = list.getByRole("button", { name: /^No area/ });
  await areaGroup.click();
  await expect(areaGroup).toHaveAttribute("aria-expanded", "false");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.evaluate(() => {
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (frames, options) {
      if (
        this.matches(".work-group-head, .work-row") &&
        Array.isArray(frames) &&
        frames[0]?.translate === "0 8px" &&
        typeof options === "object"
      ) {
        document.documentElement.dataset.boardCascade =
          (document.documentElement.dataset.boardCascade ?? "") +
          `${options.duration}/${options.delay};`;
      }
      return animate.call(this, frames, options);
    };
  });
  await grouping.getByRole("radio", { name: "Goal", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute(
    "data-board-cascade",
    "210/0;210/60;",
  );
  await grouping.getByRole("radio", { name: "Area", exact: true }).click();
  await expect(areaGroup).toHaveAttribute("aria-expanded", "false");
  await areaGroup.click();
  await list.getByRole("button", { name: /Gamma/ }).click();
  await page.getByRole("combobox", { name: "Status", exact: true }).click();
  await page.getByRole("option", { name: "In review", exact: true }).click();
  await page
    .getByRole("button", { name: "Close task", exact: true })
    .last()
    .click();
  await expect.poll(() => status("Gamma")).toBe("review");
  const waiting = list.locator(".work-group.waiting");
  const waitingToggle = waiting.getByRole("button", {
    name: /^Waiting for you/,
  });
  const waitingContent = waiting.locator(".work-group-content");
  const waitingTask = waitingContent.getByRole("button", { name: /Gamma/ });
  await expect(waitingTask).toContainText("In review");
  await expect(list.locator(".work-head")).toHaveCSS(
    "border-bottom-width",
    "0px",
  );
  await waitingToggle.click();
  await expect(waitingToggle).toHaveAttribute("aria-expanded", "false");
  await expect(waitingContent).toHaveAttribute("inert", "");
  await expect(waitingTask).toHaveCount(0);
  await expect(waitingContent).toHaveCSS("grid-template-rows", "0px");
  await expect(waitingToggle.locator(".icon").first()).toHaveCSS(
    "transform",
    "none",
  );
  const boardView = page.getByRole("radiogroup", { name: "Board view" });
  await grouping.getByRole("radio", { name: "Who", exact: true }).click();
  await boardView.getByRole("radio", { name: /^Kanban/ }).click();
  await expect(list).toHaveCount(0);
  await boardView.getByRole("radio", { name: /^List/ }).click();
  await expect(
    grouping.getByRole("radio", { name: "Who", exact: true }),
  ).toBeChecked();
  await expect(waitingToggle).toHaveAttribute("aria-expanded", "false");
  await waitingToggle.press("Enter");
  await expect(waitingToggle).toHaveAttribute("aria-expanded", "true");
  await expect(waitingTask).toBeVisible();
  await expect(waitingContent).toHaveCSS("opacity", "1");

  // The Archive lists both concluded tasks and reopens one in a stage of the board.
  // dnd-kit swallows a click that lands on the same tick as the drop, so the move is retried.
  await expect(async () => {
    await page
      .getByRole("navigation", { name: "Navigation", exact: true })
      .getByRole("button", { name: "Archive", exact: true })
      .click();
    await expect(
      page.getByRole("searchbox", { name: "Search the Archive" }),
    ).toBeVisible({ timeout: 500 });
  }).toPass();
  const archived = page.locator(".archive-row");
  await expect(archived).toHaveCount(2);
  await expect(
    archived.first().locator(".archive-refs .project-mark.plain"),
  ).toBeVisible();
  await expect(archived.first().locator(".swatch")).toHaveCount(0);
  const archiveSearch = page.getByRole("searchbox", {
    name: "Search the Archive",
  });
  await archiveSearch.fill("task that does not exist");
  const archiveEmpty = page.locator(".results-empty");
  await expect(archiveEmpty.getByRole("status")).toContainText("No results");
  await archiveEmpty.getByRole("button", { name: "Clear search" }).click();
  await expect(archiveSearch).toBeFocused();
  await expect(archiveSearch).toHaveValue("");
  await expect(archived).toHaveCount(2);
  await archiveSearch.fill("Alpha");
  await expect(archived).toHaveCount(1);
  const archiveClear = page.getByRole("button", { name: "Clear search" });
  await archiveClear.focus();
  await expect(archiveClear).toBeFocused();
  await archiveClear.press("Enter");
  await expect(archiveSearch).toBeFocused();
  await expect(archiveSearch).toHaveValue("");
  await expect(archived).toHaveCount(2);
  await archived
    .filter({ hasText: "Alpha" })
    .locator(".row-button")
    .click({ button: "right" });
  await page.getByRole("menuitem", { name: "Reopen in…", exact: true }).click();
  await page
    .getByRole("menu", { name: "Reopen in stage", exact: true })
    .getByRole("menuitemradio", { name: "To do", exact: true })
    .click();
  await expect(archived).toHaveCount(1);
  await expect.poll(() => status("Alpha"), { timeout: 10000 }).toBe("todo");
});

test("Archive highlights search matches inside goal and task buttons", async ({
  page,
  request,
}) => {
  await command(request, "create_workspace", { name: "Archive search" });
  const project = await command<{ id: string }>(request, "save_project", {
    name: "Launch project",
  });
  const goal = await command<{ id: string }>(request, "save_goal", {
    projectId: project.id,
    name: "Lançar o gestor",
  });
  const { categories } = await command<Snapshot>(request, "load_snapshot");
  const task = await command<{ id: string }>(request, "save_task", {
    input: {
      projectId: project.id,
      goalId: goal.id,
      title: "Validar decisões",
      assignee: "user",
      status: "todo",
      category: categories.find((item) => item.projectId === project.id)!.name,
    },
  });
  await command(request, "move_task", {
    taskId: task.id,
    projectId: project.id,
    status: "done",
  });

  await page.goto("/");
  const archive = page
    .getByRole("navigation", { name: "Navigation" })
    .getByRole("button", { name: "Archive", exact: true });
  await archive.click();
  const search = page.getByRole("searchbox", { name: "Search the Archive" });
  const goalButton = page.getByRole("button", { name: "Lançar o gestor" });
  const taskButton = page.getByRole("button", { name: "Validar decisões" });
  await search.fill("lanca");
  const goalMatch = goalButton.locator("mark");
  await expect(goalMatch).toHaveText("Lança");
  await expect(taskButton.locator("mark")).toHaveCount(0);
  const highlight = await goalMatch.evaluate((mark) => {
    const { color, backgroundColor } = getComputedStyle(mark);
    return { color, backgroundColor };
  });
  await goalMatch.hover();
  await expect(goalButton).not.toHaveCSS(
    "background-color",
    "rgba(0, 0, 0, 0)",
  );
  await expect(goalMatch).toHaveCSS("color", highlight.color);
  await expect(goalMatch).toHaveCSS(
    "background-color",
    highlight.backgroundColor,
  );
  await expect(goalMatch).toHaveCSS("text-decoration-line", "none");
  await goalMatch.click();
  await expect(search).toBeHidden();

  await archive.click();
  await search.fill("decisoes");
  const taskMatch = taskButton.locator("mark");
  await expect(taskMatch).toHaveText("decisões");
  const bounds = (await taskMatch.boundingBox())!;
  await page.mouse.click(
    bounds.x + bounds.width / 2,
    bounds.y + bounds.height / 2,
  );
  await expect(page.locator(".sheet")).toHaveAccessibleName(
    "Task: Validar decisões",
  );
});

test("Archive fits project pills and keeps the remaining projects in the selector", async ({
  page,
  request,
}, info) => {
  await command(request, "create_workspace", {
    name: `Archive filters ${info.project.name}`,
  });
  for (const name of [
    "A project with a longer name",
    "B",
    "C",
    "D",
    "E",
    "F",
    "G",
  ]) {
    const project = await command<{ id: string }>(request, "save_project", {
      name,
    });
    const { categories } = await command<Snapshot>(request, "load_snapshot");
    await command(request, "save_task", {
      input: {
        projectId: project.id,
        title: `Delivered in ${name}`,
        details: "",
        category: categories.find(
          (category) => category.projectId === project.id,
        )!.name,
        assignee: "user",
        status: "done",
      },
    });
  }

  await page.setViewportSize({ width: 1920, height: 900 });
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Navigation", exact: true })
    .getByRole("button", { name: "Archive", exact: true })
    .click();
  const projects = page.getByRole("group", { name: "Project", exact: true });
  const pills = projects.getByRole("button");
  const more = projects.getByRole("combobox", { name: /^More projects/ });
  await expect(pills).toHaveCount(6);

  await page.setViewportSize({ width: 900, height: 900 });
  await expect.poll(() => pills.count()).toBeLessThan(6);
  await expect(
    page.getByRole("radiogroup", { name: "Group by" }),
  ).toBeVisible();
  const rowOffset = await page.locator(".archive-tools").evaluate((toolbar) => {
    const search = toolbar.querySelector("input")!.getBoundingClientRect();
    const grouping = toolbar
      .querySelector(".segmented")!
      .getBoundingClientRect();
    return Math.abs(
      search.y + search.height / 2 - grouping.y - grouping.height / 2,
    );
  });
  expect(rowOffset).toBeLessThan(1);
  await more.click();
  const option = page
    .getByRole("listbox", { name: /^More projects/ })
    .getByRole("option")
    .last();
  const name = await option.locator(".popover-label").innerText();
  await option.click();
  await expect(page.locator(".archive-row")).toHaveCount(1);
  await expect(page.locator(".archive-row")).toContainText(
    `Delivered in ${name}`,
  );
});

test("goal sections, board areas and project attention use the real workspace", async ({
  page,
  request,
}, info) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await command(request, "create_workspace", {
    name: `Atlas ${info.project.name}`,
  });
  const project = await command<{ id: string }>(request, "save_project", {
    name: "Atlas verification",
    color: 0,
    repositoryPath: null,
    documentsFolder: null,
  });
  const category = (
    await command<Snapshot>(request, "load_snapshot")
  ).categories.find((category) => category.projectId === project.id)!.name;
  const goals: { id: string; name: string; version: string }[] = [];
  for (let index = 0; index < 25; index++) {
    const goal = await command<{ id: string; name: string; version: string }>(
      request,
      "save_goal",
      {
        projectId: project.id,
        name: `Release ${String(index + 1).padStart(2, "0")}`,
        description: "Verify the complete project navigation",
        version: `0.${4 + Math.floor(index / 5)}.${index % 5}`,
        targetDate: index === 0 ? "2026-11-12" : null,
      },
    );
    goals.push(goal);
    const concluded = index >= 10;
    const waiting = index === 8 || index === 9;
    const entries = concluded
      ? [{ title: "Delivered", status: "done", area: "Sidebar" }]
      : [
          { title: "Favorites", status: "todo", area: "Sidebar" },
          { title: "Navigation", status: "todo", area: "Sidebar" },
          {
            title: "Session activity",
            status: waiting ? "todo" : "inProgress",
            area: "Agents",
          },
          {
            title: "Dependencies",
            status: waiting ? "todo" : "review",
            area: "Board",
          },
          {
            title: "Keyboard navigation",
            status: waiting ? "todo" : "backlog",
            area: "Board",
          },
          { title: "Independent task", status: "todo", area: null },
        ];
    for (const entry of entries)
      await command(request, "save_task", {
        taskId: null,
        input: {
          projectId: project.id,
          goalId: goal.id,
          title: `${entry.title} ${index + 1}`,
          details: "",
          category,
          assignee:
            index === 0 && entry.title === "Session activity"
              ? "agent"
              : "user",
          status: entry.status,
          area: entry.area,
          agentSummary: null,
          repositoryBranch: null,
          commitHash: null,
          pullRequestUrl: null,
          pullRequestNumber: null,
        },
      });
    if (concluded)
      await command(request, "complete_goal", {
        projectId: project.id,
        goalId: goal.id,
        completed: true,
      });
  }
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await openProject(page, "Atlas verification");
  const goalRegion = page.getByRole("region", { name: "Goals", exact: true });
  await expect(projectTab(page, "Home")).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expect(goalRegion.locator("[data-goal-thumbnail]")).toHaveCount(8);
  const waiting = goalRegion.getByRole("region", { name: "Not started" });
  await expect(waiting.getByRole("listitem")).toHaveCount(2);
  const delivered = goalRegion.getByRole("region", {
    name: "Recently delivered",
  });
  await expect(delivered.getByRole("listitem")).toHaveCount(5);
  await expect(
    delivered.getByRole("button", { name: "See all in the Archive" }),
  ).toBeVisible();
  await page.screenshot({ path: info.outputPath("home-goals.png") });
  await delivered
    .getByRole("listitem")
    .first()
    .getByRole("button")
    .first()
    .click();
  const board = page.locator(".goal-board-surface");
  await expect(board.locator(".goal-recap")).toBeVisible();
  await page.screenshot({ path: info.outputPath("concluded-goal.png") });

  await page
    .getByRole("navigation", { name: "Navigation", exact: true })
    .getByRole("button", { name: "Archive", exact: true })
    .click();
  const archivedGoal = page
    .locator(".archive-group-head")
    .getByRole("button", { name: goals[10].name, exact: true });
  await expect(archivedGoal.locator(".icon")).toBeVisible();
  await page.getByRole("radio", { name: "Project", exact: true }).click();
  await archivedGoal.click();
  await expect(page.locator(".goal-crumb")).toHaveAccessibleName(
    `Atlas verification · Goal: ${goals[10].name}`,
  );
  await expect(board.locator(".goal-recap")).toBeVisible();

  const header = page.locator(".topbar");
  const back = header.getByRole("button", { name: "Back", exact: true });
  const forward = header.getByRole("button", { name: "Forward", exact: true });
  await back.click();
  await expect(archivedGoal).toBeVisible();
  await expect(
    page.getByRole("radio", { name: "Project", exact: true }),
  ).toHaveAttribute("aria-checked", "true");
  await forward.click();
  await expect(page.locator(".goal-crumb")).toHaveAccessibleName(
    `Atlas verification · Goal: ${goals[10].name}`,
  );
  await expect(board.locator(".goal-recap")).toBeVisible();

  const firstGoal = page.locator(`[data-goal-thumbnail="${goals[0].id}"]`);
  await page.keyboard.press("ControlOrMeta+-");
  await expect(firstGoal).toBeVisible();
  await firstGoal.click();
  await expect(board.locator(".column")).toHaveCount(5);
  await expect(board.getByRole("region", { name: "Backlog" })).toBeVisible();
  await expect(board.locator(".done-column")).toHaveCount(1);
  await page.screenshot({ path: info.outputPath("board-grouped.png") });

  const favorite = board.getByRole("button", { name: /^Favorites 1,/ });
  await favorite.press("Space");
  await favorite.press("ArrowRight");
  await favorite.press("ArrowRight");
  await favorite.press("Space");
  await expect(
    board
      .getByRole("region", { name: "In review", exact: true })
      .getByText("Favorites 1", { exact: true }),
  ).toBeVisible();
  await expect
    .poll(
      async () =>
        (await command<Snapshot>(request, "load_snapshot")).tasks.find(
          (task) => task.goalId === goals[0].id && task.title === "Favorites 1",
        )?.area,
    )
    .toBe("Sidebar");
  await expect
    .poll(
      async () =>
        (await command<Snapshot>(request, "load_snapshot")).tasks.find(
          (task) => task.goalId === goals[0].id && task.title === "Favorites 1",
        )?.status,
    )
    .toBe("review");
  // Kanban keeps stage columns. The List groups the same tasks by area.
  await expect(board.locator(".board-area-heading")).toHaveCount(0);
  await page.screenshot({ path: info.outputPath("board-areas.png") });

  await page.keyboard.press("ControlOrMeta+Shift+l");
  await expect(board.locator(".board-list")).toBeVisible();
  const areaToggle = board.getByRole("button", { name: /^Sidebar/ });
  const navigationTask = board.getByRole("button", { name: /Navigation 1/ });
  await expect(areaToggle).toHaveAttribute("aria-expanded", "true");
  await expect(navigationTask).toBeVisible();
  await areaToggle.click();
  await expect(areaToggle).toHaveAttribute("aria-expanded", "false");
  await expect(navigationTask).toHaveCount(0);
  await areaToggle.click();
  await expect(navigationTask).toBeVisible();

  await page.keyboard.press("ControlOrMeta+-");
  await expect(goalRegion).toBeVisible();
  await firstGoal.dispatchEvent("wheel", { deltaY: -90, altKey: true });
  await expect(board.locator(".board-list")).toBeVisible();
  await page.keyboard.press("ControlOrMeta+Shift+ArrowRight");
  await expect(page.locator(".goal-crumb")).toHaveAccessibleName(
    `Atlas verification · Goal: ${goals[1].name}`,
  );
  await page.keyboard.press("ControlOrMeta+Shift+ArrowLeft");
  await expect(page.locator(".goal-crumb")).toHaveAccessibleName(
    `Atlas verification · Goal: ${goals[0].name}`,
  );
  await page.keyboard.press("ControlOrMeta+Shift+ArrowLeft");
  await expect(page.locator(".goal-crumb")).toHaveAccessibleName(
    "Atlas verification · Goal: Every task",
  );
  await page.keyboard.press("ControlOrMeta+Shift+ArrowLeft");
  await expect(page.locator(".goal-crumb")).toHaveAccessibleName(
    "Atlas verification · Goal: Every task",
  );
  await page.keyboard.press("ControlOrMeta+Shift+ArrowRight");
  await expect(page.locator(".goal-crumb")).toHaveAccessibleName(
    `Atlas verification · Goal: ${goals[0].name}`,
  );
  await page.keyboard.press("ControlOrMeta+[");
  await expect(goalRegion).toBeVisible();
  await page.keyboard.press("ControlOrMeta+]");
  await expect(board.locator(".board-list")).toBeVisible();
  const navigation = page.getByRole("navigation", {
    name: "Navigation",
    exact: true,
  });
  const reviewCount = (
    await command<Snapshot>(request, "load_snapshot")
  ).tasks.filter(
    (task) => task.projectId === project.id && task.status === "review",
  ).length;
  await expect(navigation.locator(".project-review-count")).toHaveText(
    String(reviewCount),
  );
  await expect(
    navigation.getByRole("button", {
      name: `Atlas verification, ${reviewCount} waiting for you, Agent working on 1 task`,
      exact: true,
    }),
  ).toBeVisible();
  await expect(navigation.getByRole("button", { name: /Release/ })).toHaveCount(
    0,
  );
  const sidebar = page.locator(".sidebar-button");
  await expect(sidebar).toHaveAttribute("aria-label", "Collapse sidebar");
  await page.keyboard.press("ControlOrMeta+b");
  await expect(sidebar).toHaveAttribute("aria-label", "Expand sidebar");
  await page.mouse.move(600, 300);
  await expect(page.locator(".sidebar")).toHaveAttribute("inert", "");
  await sidebar.click();
  await expect(navigation).toBeVisible();
  const grip = page.locator(".sidebar-resizer");
  await grip.hover();
  const expandedWidth = (await navigation.boundingBox())!.width;
  const handle = (await grip.boundingBox())!;
  await page.mouse.move(handle.x + 2, handle.y + 200);
  await page.mouse.down();
  await page.mouse.move(handle.x + 62, handle.y + 200, { steps: 10 });
  await page.mouse.up();
  await expect
    .poll(async () => (await navigation.boundingBox())!.width)
    .toBeGreaterThan(expandedWidth);
  const few = await command<{ id: string }>(request, "save_project", {
    name: "Few goals preview",
    color: 1,
    repositoryPath: null,
    documentsFolder: null,
  });
  const fewCategory = (
    await command<Snapshot>(request, "load_snapshot")
  ).categories.find((category) => category.projectId === few.id)!.name;
  for (let index = 0; index < 3; index++) {
    const goal = await command<{ id: string }>(request, "save_goal", {
      projectId: few.id,
      name: ["Sidebar and navigation", "Agent presence", "Board by areas"][
        index
      ],
      version: `0.4.${index}`,
      description: "",
      targetDate: null,
    });
    for (let taskIndex = 0; taskIndex < 6; taskIndex++)
      await command(request, "save_task", {
        input: {
          projectId: few.id,
          goalId: goal.id,
          title: [
            "Navigate between releases",
            "Pin recent areas",
            "Show active agents",
            "Retain session context",
            "Keyboard shortcuts",
            "Read without distractions",
          ][taskIndex],
          details: "",
          category: fewCategory,
          assignee: "user",
          status:
            index === 2
              ? "todo"
              : ["todo", "todo", "inProgress", "review", "backlog", "done"][
                  taskIndex
                ],
          area: ["Sidebar", "Sidebar", "Agents", "Agents", "Board", null][
            taskIndex
          ],
        },
      });
  }
  await page.reload();
  await page
    .getByRole("navigation", { name: "Navigation", exact: true })
    .getByRole("button", { name: /^Few goals preview/ })
    .click();
  await showGoals(page);
  await expect(page.locator("[data-goal-thumbnail]")).toHaveCount(2);
  await page.screenshot({ path: info.outputPath("overview-few-goals.png") });
  const firstFew = page.locator("[data-goal-thumbnail]").first();
  await firstFew.focus();
  await page.keyboard.press("Shift+F10");
  await expect(
    page.getByRole("menuitem", { name: "Edit goal…", exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("menuitem", { name: "Edit goal…", exact: true }),
  ).toHaveCount(0);
  await expect(goalRegion).toBeVisible();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await firstFew.click();
  await expect(board).toBeVisible();
  await showGoals(page);
  await goalRegion.getByRole("button", { name: /Board by areas/ }).click();
  await expect(
    board.locator('.column[data-status="inProgress"] .card'),
  ).toHaveCount(0);
  await page.screenshot({ path: info.outputPath("board-empty-lanes.png") });

  expect(errors).toEqual([]);
});
