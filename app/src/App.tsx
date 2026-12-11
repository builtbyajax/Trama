import {
  CardFieldsContext,
  readCardFields,
  type CardFields,
} from "./lib/taskCards";
import {
  addTransitionType,
  startTransition,
  ViewTransition,
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
} from "react";
import { AgentProfilesContext } from "./lib/agents";
import { animatePageReveal } from "./lib/pageReveal";
import { slideTabs } from "./lib/tabSlide";
import { Board } from "./components/Board";
import { ConnectionNotice } from "./components/ConnectionNotice";
import { NoticeHostContext } from "./lib/notices";
import { BrandMark } from "./components/BrandMark";
import { Icon, StatusIcon } from "./components/Icon";
import {
  ProjectPages,
  projectPages,
  BoardViews,
  ProjectHeader,
  type ProjectMode,
} from "./components/BoardFilters";
import { defaultFilter, matchesFilter, type BoardFilter } from "./lib/filters";
import { NotesView, type NoteOpenRequest } from "./components/notes/NotesView";
import { ProjectNotesSetup } from "./components/notes/NotesSetup";
import { Vaults, type VaultView } from "./components/notes/Vaults";
import { Segmented } from "./components/Segmented";
import { ProjectLabelsManager } from "./components/ProjectLabelsManager";
import { Topbar, type Crumb, type TopbarGoal } from "./components/Topbar";
import { Startup } from "./components/Startup";
import { Preferences, PreferencesNav } from "./components/Preferences";
import { useAppCommands } from "./hooks/useAppCommands";
import { useBoardMoves } from "./hooks/useBoardMoves";
import { useBranches } from "./hooks/useBranches";
import { useHintKey } from "./hooks/useHintKey";
import { useNavigation } from "./hooks/useNavigation";
import { useSidebarLayout } from "./hooks/useSidebarLayout";
import { useSnapshot } from "./hooks/useSnapshot";
import { useToast } from "./hooks/useToast";
import { useAppUpdater } from "./hooks/useAppUpdater";
import { useWorkspaces } from "./hooks/useWorkspaces";
import { Tooltips } from "./components/Tooltips";
import { ToastCountdown } from "./components/ToastCountdown";
import {
  ArchivePage,
  archiveSections,
  defaultArchiveView,
  type ArchiveView,
} from "./components/ArchivePage";
import { AgentsPage } from "./components/AgentsPage";
import { BoardList } from "./components/BoardList";
import { ProjectPage } from "./components/ProjectPage";
import { GoalBoardTransition } from "./components/GoalBoardTransition";
import { goalStage, overviewGoals, openOverviewGoals } from "./lib/versions";
import { useStoredState } from "./hooks/useStoredState";
import { readBoardColumnWidth, type BoardColumnWidth } from "./lib/boardWidth";
import {
  gestureKeyHeld,
  readNavigationGestures,
} from "./lib/navigationGestures";
import { Overview, OverviewFilters } from "./components/Overview";
import { defaultOverviewPeriod, type OverviewPeriod } from "./lib/overview";
import {
  Sidebar,
  projectHues,
  sidebarWorkItems,
  type Destination,
} from "./components/Sidebar";
import { GitProject } from "./components/git/GitProject";
import { ProjectComposer, ProjectDelete } from "./components/ProjectComposer";
import { ProjectSwitcher } from "./components/ProjectSwitcher";
import { SearchPanel } from "./components/SearchPanel";
import { ShortcutsSheet } from "./components/ShortcutsSheet";
import { TaskComposer } from "./components/TaskComposer";
import { TaskSheet, type SheetMode } from "./components/TaskSheet";
import { areaNames, categoryNames } from "./components/TaskFields";
import {
  copyText,
  editTask,
  errorMessage,
  moveFlowTask,
  openUrl,
} from "./lib/api";
import { taskStage } from "./lib/flow";
import { ContextMenu, type MenuItem } from "./components/Sidebar";
import { StageTools, type StageTool } from "./components/StageTools";
import { TaskDelete } from "./components/TaskDelete";
import { UpdateNotices } from "./components/UpdateNotices";
import { ProjectMove } from "./components/ProjectMove";
import {
  GoalComplete,
  GoalComposer,
  GoalDelete,
  GoalReopen,
  goalChoices,
  goalSearch,
  orderGoals,
} from "./components/Goals";
import { GoalRecap } from "./components/GoalRecap";
import {
  WorkspaceButton,
  WorkspaceComposer,
  WorkspaceNaming,
  WorkspaceLeave,
  otherWorkspaces,
  workspaceName,
} from "./components/Workspaces";
import {
  completeGoal,
  createWorkspace,
  dismissOrganized,
  editWorkspace,
  openWorkspace,
} from "./lib/api";
import {
  taskMenuItems,
  taskMenuLabel,
  type MenuRequest,
} from "./components/TaskMenu";
import { isMac, shortcutLabel, shortcuts } from "./lib/shortcuts";
import { store, stored } from "./lib/storage";
import { recentSearchResults, rememberSearchItem } from "./lib/recentSearch";
import {
  boardStatuses,
  byPosition,
  goalProgress,
  isAgentWorking,
  statusTitle,
  type BoardView,
  type GitFocus,
  type Goal,
  type Project,
  type Task,
  type TaskAssignee,
  type TaskStatus,
  type Workspace,
} from "./lib/types";
import { t } from "./lib/i18n";

const lastGoalKey = (projectId: string) =>
  `trama.project.last-goal.${projectId}`;

function revealBoardPreview(goalId: string) {
  const frame = document.querySelector(
    `.project-page [data-goal-board-anchor="${CSS.escape(goalId)}"]`,
  );
  frame?.scrollIntoView({
    block: "nearest",
    inline: "nearest",
    behavior: "instant",
  });
  return frame !== null;
}

export function App() {
  const { toast, notify, dismiss, hold, release } = useToast();
  const updater = useAppUpdater();
  const [gitFocus, setGitFocus] = useState<GitFocus | null>(null);
  const {
    place,
    setPlace,
    canBack,
    canForward,
    visit,
    go,
    replace,
    forget,
    ...nav
  } = useNavigation(
    () => closeDetails(),
    () => setGitFocus(null),
  );
  const { destination, mode } = place;
  const goalZoom = useRef<{ id: string; mode: "project" | "board" } | null>(
    null,
  );
  const { snapshot, error, revision, refresh } = useSnapshot();
  const connectionMessage = error;
  const [noticeHost, setNoticeHost] = useState<HTMLDivElement | null>(null);
  const { data, landedId, setLandedId, move } = useBoardMoves(
    snapshot,
    refresh,
    notify,
  );
  const profiles = useMemo(
    () => new Map((snapshot?.agentProfiles ?? []).map((p) => [p.id, p])),
    [snapshot?.agentProfiles],
  );
  const [filters, setFilters] = useState<Record<string, BoardFilter>>({});
  const [overviewPeriod, setOverviewPeriod] = useState<OverviewPeriod>(
    defaultOverviewPeriod,
  );
  const [overviewScope, setOverviewScope] = useState<{
    database: string;
    id: string;
  } | null>(null);
  const overviewProjectId =
    overviewScope?.database === data?.databasePath &&
    data?.projects.some((project) => project.id === overviewScope?.id)
      ? (overviewScope?.id ?? "")
      : "";
  // Whether the board's done column is open, per project and goal; unset follows the goal.
  const [selected, setSelected] = useState<{
    id: string;
    cardPreview?: boolean;
    entryMotion?: "list" | "overview";
    activityEntry?: { id: string; openedAt: number };
  } | null>(null);
  const taskPreviewOrigin = useRef<HTMLElement | null>(null);
  const [sheetMode, setSheetMode] = useState<SheetMode>("sheet");
  function changeSheetMode(next: SheetMode) {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setSheetMode(next);
      return;
    }
    startTransition(() => {
      addTransitionType(next === "page" ? "task-expand" : "task-collapse");
      setSheetMode(next);
    });
  }
  const closeGuard = useRef<(() => boolean) | null>(null);
  const [search, setSearch] = useState(false);
  const [switcher, setSwitcher] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [labelsManager, setLabelsManager] = useState<
    "categories" | "areas" | null
  >(null);
  const [composer, setComposer] = useState<{
    projectId: string;
    status: TaskStatus;
  } | null>(null);
  const [projectComposer, setProjectComposer] = useState<{
    project?: Project;
  } | null>(null);
  const [projectDelete, setProjectDelete] = useState<Project | null>(null);
  const [projectMove, setProjectMove] = useState<Project | null>(null);
  const workspaces = useWorkspaces(notify);
  const [taskMenu, setTaskMenu] = useState<MenuRequest | null>(null);
  const [taskDelete, setTaskDelete] = useState<Task | null>(null);
  const [taskGoalMenu, setTaskGoalMenu] = useState<MenuRequest | null>(null);
  // The view of the project's Board tab, kept for each project.
  const [boardViews, setBoardViews] = useStoredState<Record<string, BoardView>>(
    "trama.boardViews",
    (saved) => {
      try {
        const value: unknown = JSON.parse(saved ?? "{}");
        return value && typeof value === "object" && !Array.isArray(value)
          ? Object.fromEntries(
              Object.entries(value).filter(([, view]) =>
                ["kanban", "list"].includes(view as string),
              ),
            )
          : {};
      } catch {
        return {};
      }
    },
    JSON.stringify,
  );
  const [cardFields, setCardFields] = useStoredState<CardFields>(
    "trama.cardFields.v1",
    readCardFields,
    JSON.stringify,
  );
  const [boardColumnWidth, setBoardColumnWidth] = useStoredState(
    "trama.boardColumnWidth.v1",
    readBoardColumnWidth,
    (width: BoardColumnWidth) => width,
  );
  const [archiveView, setArchiveView] =
    useState<ArchiveView>(defaultArchiveView);
  const [vaultView, setVaultView] = useState<VaultView>("notes");
  useEffect(
    () => setVaultView("notes"),
    [destination.kind, data?.databasePath],
  );
  const [stageTool, setStageTool] = useState<StageTool | null>(null);
  const [taskStatusMenu, setTaskStatusMenu] = useState<MenuRequest | null>(
    null,
  );
  const [goalComposer, setGoalComposer] = useState<{
    projectId: string;
    goal?: Goal;
  } | null>(null);
  const [goalComplete, setGoalComplete] = useState<Goal | null>(null);
  const [goalDelete, setGoalDelete] = useState<Goal | null>(null);
  const [goalReopen, setGoalReopen] = useState<Goal | null>(null);
  const edited = workspaces.composer?.workspace;
  const [workspaceLeave, setWorkspaceLeave] = useState<{
    workspace: Workspace;
    mode: "remove" | "delete";
  } | null>(null);
  // Leaving the open workspace switches to another that exists first, when there is one.
  const leaveFallback =
    workspaceLeave?.workspace.path === workspaces.list?.active
      ? workspaces.list?.workspaces.find(
          (w) => w.path !== workspaceLeave?.workspace.path && !w.missing,
        )
      : undefined;
  const [noteRequest, setNoteRequest] = useState<NoteOpenRequest | null>(null);
  const clearNoteRequest = useCallback((request: NoteOpenRequest) => {
    setNoteRequest((current) => (current === request ? null : current));
  }, []);
  const project =
    destination.kind === "project"
      ? data?.projects.find((p) => p.id === destination.id)
      : undefined;
  const pageKey =
    destination.kind === "project"
      ? `project:${destination.id}`
      : destination.kind === "preferences"
        ? `preferences:${destination.section ?? "general"}`
        : destination.kind;
  const boardGoalScope =
    mode === "board" && project
      ? (filters[project.id]?.goal ?? defaultFilter.goal)
      : null;
  const overviewFilter =
    destination.kind === "overview"
      ? `${overviewProjectId}/${overviewPeriod}`
      : null;
  const hasPage = data !== null;
  const [navigationGestures, setNavigationGestures] = useStoredState(
    "trama.navigation-gestures.v1",
    readNavigationGestures,
    JSON.stringify,
  );
  const windowFrame = useRef<HTMLDivElement>(null);
  const wheelGesture = useRef({
    action: "",
    at: -Infinity,
    x: 0,
    y: 0,
    reverse: 0,
    used: false,
  });
  const previousPage = useRef<{
    key: string;
    goal: string | null;
    overviewFilter: string | null;
    boardView: BoardView;
  } | null>(null);
  const pageContent = useRef<HTMLDivElement>(null);
  const navigationTab = destination.kind === "notes" ? vaultView : mode;
  const navigationDrag = useRef<{
    pointerId: number;
    x: number;
    y: number;
    page: string;
    tab: ProjectMode | VaultView;
  } | null>(null);
  const boardView: BoardView =
    project && boardViews[project.id] === "list" ? "list" : "kanban";
  const setBoardView = (view: BoardView | ((view: BoardView) => BoardView)) => {
    if (!project) return;
    const apply = () =>
      setBoardViews((all) => {
        const current = all[project.id] === "list" ? "list" : "kanban";
        return {
          ...all,
          [project.id]: typeof view === "function" ? view(current) : view,
        };
      });
    if (
      mode === "board" &&
      typeof document.startViewTransition === "function" &&
      !matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      startTransition(() => {
        addTransitionType("page-switch");
        apply();
      });
    } else apply();
  };
  // Notes and History keep independent controls for their internal panels.
  const panel = project && (mode === "notes" || mode === "git") ? mode : null;
  // The title of the diff open over the history; the topbar names it and its Back closes it.
  const [diffTitle, setDiffTitle] = useState<string | null>(null);
  const reading = panel === "git" && diffTitle !== null;
  const { sidebarExpanded, sidebarWidth, setSidebarWidth, toggleSidebar } =
    useSidebarLayout();
  // Notes, History and the diff swap the sidebar's contents and share its open state.
  const [notesStatus, setNotesStatus] = useState<
    (Pick<Project, "id" | "documentsFolder"> & { ready: boolean }) | null
  >(null);
  const currentNotesStatus =
    notesStatus &&
    notesStatus.id === project?.id &&
    notesStatus.documentsFolder === project.documentsFolder
      ? notesStatus
      : null;
  const notesAside =
    project &&
    mode === "notes" &&
    project.documentsFolder &&
    currentNotesStatus?.ready !== false
      ? project
      : null;
  const [repositoryStatus, setRepositoryStatus] = useState<
    (Pick<Project, "id" | "repositoryPath"> & { ready: boolean }) | null
  >(null);
  const currentRepositoryStatus =
    repositoryStatus &&
    repositoryStatus.id === project?.id &&
    repositoryStatus.repositoryPath === project.repositoryPath
      ? repositoryStatus
      : null;
  const historyAside =
    project &&
    mode === "git" &&
    project.repositoryPath &&
    currentRepositoryStatus?.ready !== false
      ? project
      : null;
  const sidebarVisible = sidebarExpanded;
  const inPreferences = destination.kind === "preferences";
  const hasLocalSidebar = Boolean(notesAside || historyAside);
  const canToggleGlobalNavigation = Boolean(
    (notesAside && currentNotesStatus?.ready) ||
    (historyAside && currentRepositoryStatus?.ready),
  );
  const [globalNavigation, setGlobalNavigation] = useState(false);
  const globalNavigationOpen = hasLocalSidebar && globalNavigation;
  const navigationReturnFocus = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    setGlobalNavigation(false);
    navigationReturnFocus.current = null;
  }, [pageKey, mode, data?.databasePath, hasLocalSidebar]);
  function closeGlobalNavigation(restoreFocus = false) {
    setGlobalNavigation(false);
    const target = navigationReturnFocus.current;
    navigationReturnFocus.current = null;
    if (restoreFocus && target)
      requestAnimationFrame(() => target.focus({ preventScroll: true }));
  }
  function toggleGlobalNavigation() {
    if (!canToggleGlobalNavigation || document.querySelector("dialog[open]"))
      return;
    if (globalNavigationOpen) closeGlobalNavigation(true);
    else {
      navigationReturnFocus.current =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
      setGlobalNavigation(true);
    }
  }
  const [sidebarPreview, setSidebarPreview] = useState(false);
  const [workspaceMenuOpen, setWorkspaceMenuOpen] = useState(false);
  const pointerOutsidePreview = useRef(false);
  const canPreviewSidebar = !inPreferences && !sidebarVisible;
  const previewingSidebar = canPreviewSidebar && sidebarPreview;
  useEffect(() => {
    setSidebarPreview(false);
  }, [canPreviewSidebar]);
  useEffect(() => {
    if (!previewingSidebar) {
      pointerOutsidePreview.current = false;
      return;
    }
    let timer: number | undefined;
    const cancelClose = () => {
      window.clearTimeout(timer);
      timer = undefined;
    };
    const close = () => {
      cancelClose();
      setSidebarPreview(false);
    };
    const keepOpen = () => {
      pointerOutsidePreview.current = false;
      cancelClose();
    };
    const closeSoon = () => {
      pointerOutsidePreview.current = true;
      if (!workspaceMenuOpen) timer ??= window.setTimeout(close, 180);
    };
    const trackPointer = (event: globalThis.PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      const target = event.target;
      if (
        target instanceof Element &&
        target.closest(".sidebar, .sidebar-button, .sidebar-popover")
      ) {
        keepOpen();
        return;
      }
      // A page transition can retarget pointer events to the document.
      const sidebar = document
        .querySelector(".sidebar.is-preview")
        ?.getBoundingClientRect();
      if (
        sidebar &&
        event.clientX >= sidebar.left &&
        event.clientX <= sidebar.right &&
        event.clientY >= sidebar.top &&
        event.clientY <= sidebar.bottom
      ) {
        keepOpen();
        return;
      }
      // The strip under the toggle belongs to the route into the sidebar.
      const toggle = document
        .querySelector(".sidebar-button")
        ?.getBoundingClientRect();
      const body = document
        .querySelector(".window-body")
        ?.getBoundingClientRect();
      if (
        toggle &&
        body &&
        event.clientX >= body.left &&
        event.clientX <= toggle.right &&
        event.clientY >= toggle.bottom &&
        event.clientY <= body.top
      )
        keepOpen();
      else closeSoon();
    };
    const leaveWindow = (event: globalThis.PointerEvent) => {
      if (
        !event.relatedTarget &&
        (event.clientX <= 0 ||
          event.clientX >= window.innerWidth ||
          event.clientY <= 0 ||
          event.clientY >= window.innerHeight)
      )
        closeSoon();
    };
    const dismiss = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !workspaceMenuOpen) close();
    };
    // The menu can close without another pointer event, including on Escape.
    if (pointerOutsidePreview.current) closeSoon();
    window.addEventListener("pointermove", trackPointer);
    window.addEventListener("pointerover", trackPointer);
    window.addEventListener("pointerout", leaveWindow);
    window.addEventListener("blur", close);
    window.addEventListener("keydown", dismiss);
    return () => {
      cancelClose();
      window.removeEventListener("pointermove", trackPointer);
      window.removeEventListener("pointerover", trackPointer);
      window.removeEventListener("pointerout", leaveWindow);
      window.removeEventListener("blur", close);
      window.removeEventListener("keydown", dismiss);
    };
  }, [previewingSidebar, workspaceMenuOpen]);
  function showSidebarPreview(event: PointerEvent<HTMLElement>) {
    if (!canPreviewSidebar || event.pointerType !== "mouse") return;
    setSidebarPreview(true);
  }
  const toggleNav = inPreferences ? undefined : toggleSidebar;
  const [listControlsHost, setListControlsHost] =
    useState<HTMLDivElement | null>(null);
  const [notesHost, setNotesHost] = useState<HTMLDivElement | null>(null);
  const [historyHost, setHistoryHost] = useState<HTMLDivElement | null>(null);
  const selectedTask = data?.tasks.find((t) => t.id === selected?.id);
  // Local branches of the open project and, from the Archive, of the open task's project.
  const branches = useBranches(project, revision);
  const sheetProject = data?.projects.find(
    (p) => p.id === selectedTask?.projectId,
  );
  const otherBranches = useBranches(
    sheetProject?.id === project?.id ? undefined : sheetProject,
    revision,
  );
  const sheetBranches =
    sheetProject?.id === project?.id ? branches : otherBranches;
  /** Closes the open task unless it has unsaved edits; returns whether it closed. */
  function closeDetails(animate = false) {
    if (selectedTask && closeGuard.current?.()) return false;
    const motion =
      animate && !matchMedia("(prefers-reduced-motion: reduce)").matches;
    const card = taskPreviewOrigin.current;
    if (motion && selected?.cardPreview && card?.isConnected) {
      const bounds = card.getBoundingClientRect();
      const x = bounds.left + bounds.width / 2;
      const y = bounds.top + bounds.height / 2;
      if (document.elementsFromPoint(x, y).includes(card)) {
        startTransition(() => {
          addTransitionType("task-close");
          setSelected(null);
          setSheetMode("sheet");
        });
        return true;
      }
    }
    const closeMotion =
      sheetMode === "page"
        ? "task-dismiss"
        : selected?.entryMotion && `task-${selected.entryMotion}-close`;
    if (motion && selectedTask && closeMotion) {
      startTransition(() => {
        addTransitionType(closeMotion);
        setSelected(null);
        setSheetMode("sheet");
      });
      return true;
    }
    setSelected(null);
    setSheetMode("sheet");
    return true;
  }
  /**
   * Another project opens on the same tab; the open project again returns to its page.
   * A task from another project closes first, and stays when it has unsaved edits.
   */
  const navigate = (next: Destination, animate = false) => {
    if (globalNavigationOpen) closeGlobalNavigation();
    if (
      next.kind === "project" &&
      selectedTask &&
      selectedTask.projectId !== next.id &&
      !closeDetails()
    )
      return;
    const keep =
      next.kind === "project" &&
      destination.kind === "project" &&
      next.id !== destination.id;
    const opened = go(
      { destination: next, mode: keep ? mode : "project" },
      animate,
    );
    if (opened && next.kind === "project" && data)
      rememberSearchItem(data.databasePath, "project", next.id);
  };
  function openGoalBoard(projectId: string, goalId: string) {
    if (!data || !closeDetails()) return;
    rememberSearchItem(data.databasePath, "goal", goalId);
    setGitFocus(null);
    setFilters((value) => ({
      ...value,
      [projectId]: { ...defaultFilter, goal: goalId },
    }));
    visit({ destination: { kind: "project", id: projectId }, mode: "board" });
  }
  function back() {
    if (selectedTask) closeDetails(true);
    else if (reading) setDiffTitle(null);
    else nav.back();
  }
  function setProjectMode(next: ProjectMode) {
    if (reading) setDiffTitle(null);
    if (!project) return;
    const destination = { destination: place.destination, mode: next };
    if (goalZoom.current?.mode !== next) goalZoom.current = null;
    if (
      mode === "board" &&
      next === "project" &&
      goalBoardId !== null &&
      !selectedTask
    )
      zoomGoal(goalBoardId, "project", () => go(destination));
    else go(destination);
  }
  function slideProjectTab(next: ProjectMode) {
    if (!project || next === mode) return;
    const forward =
      projectPages.findIndex((page) => page.mode === next) >
      projectPages.findIndex((page) => page.mode === mode);
    slideTabs(forward, () => {
      if (reading) setDiffTitle(null);
      go({ destination, mode: next });
    });
  }
  function slideVaultTab(next: VaultView) {
    if (next !== vaultView)
      slideTabs(next === "folders", () => setVaultView(next));
  }
  function startNavigationDrag(event: PointerEvent<HTMLDivElement>) {
    if (
      !hasPage ||
      navigationGestures.mode !== "drag" ||
      event.defaultPrevented ||
      !gestureKeyHeld(event, navigationGestures.navigationKey) ||
      !event.isPrimary ||
      event.button !== 0 ||
      event.pointerType !== "mouse" ||
      !(event.target instanceof Element) ||
      !event.currentTarget.contains(event.target) ||
      event.target.closest("dialog[open]") ||
      document.documentElement.classList.contains("is-panning")
    )
      return;
    // The window owns the gesture so the underlying control cannot start a drag or receive a click.
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    navigationDrag.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      page: pageKey,
      tab: navigationTab,
    };
  }
  function endNavigationDrag(event: PointerEvent<HTMLDivElement>) {
    const drag = navigationDrag.current;
    navigationDrag.current = null;
    if (
      !drag ||
      drag.pointerId !== event.pointerId ||
      drag.page !== pageKey ||
      drag.tab !== navigationTab ||
      event.defaultPrevented ||
      !gestureKeyHeld(event, navigationGestures.navigationKey)
    )
      return;
    const dx = drag.x - event.clientX;
    const dy = drag.y - event.clientY;
    if (Math.max(Math.abs(dx), Math.abs(dy)) >= 80) moveByGesture(dx, dy);
  }
  function moveByGesture(dx: number, dy: number) {
    if (dx !== 0 && Math.abs(dx) >= Math.abs(dy) * 1.5) {
      if (destination.kind === "notes") {
        const next = dx > 0 ? "folders" : "notes";
        if (next === vaultView) return false;
        slideVaultTab(next);
        return true;
      }
      if (!project) return false;
      const index = projectPages.findIndex((page) => page.mode === mode);
      const next = projectPages[index + Math.sign(dx)];
      if (!next) return false;
      slideProjectTab(next.mode);
      return true;
    }
    if (dy !== 0 && Math.abs(dy) >= Math.abs(dx) * 1.5) {
      const destinations: Destination[] = [
        ...sidebarWorkItems.map(({ kind }) => ({ kind })),
        ...(data?.projects ?? []).map(({ id }) => ({
          kind: "project" as const,
          id,
        })),
        {
          kind: "preferences",
          ...(updater.updateNoticeDismissed && { section: "updates" }),
        },
      ];
      const index = destinations.findIndex((item) =>
        item.kind === "project"
          ? destination.kind === "project" && item.id === destination.id
          : item.kind === destination.kind,
      );
      const next = destinations[index + Math.sign(dy)];
      if (!next) return false;
      if (reading) setDiffTitle(null);
      navigate(next, true);
      return true;
    }
    return false;
  }
  function zoomGoal(
    id: string,
    next: "project" | "board",
    navigate: () => void,
  ) {
    if (goalZoom.current?.mode === next) return;
    if (
      matchMedia("(prefers-reduced-motion: reduce)").matches ||
      typeof document.startViewTransition !== "function" ||
      (next === "board" && !revealBoardPreview(id))
    ) {
      navigate();
      return;
    }
    goalZoom.current = { id, mode: next };
    startTransition(() => {
      addTransitionType("goal-overview");
      navigate();
    });
  }
  /** Leaves the board for the project page, where the goals are. */
  function showProjectPage() {
    if (closeDetails()) setProjectMode("project");
  }
  /** Opens a project's Notes tab, on a note and the text searched in it when given. */
  function openNote(
    projectId: string,
    path?: string,
    find?: string,
    edit?: boolean,
  ) {
    if (
      go({ destination: { kind: "project", id: projectId }, mode: "notes" })
    ) {
      setNoteRequest(path ? { projectId, path, find, edit } : null);
    }
  }
  function newTask(status?: TaskStatus) {
    if (!snapshot) return;
    if (!snapshot.projects.length) {
      notify(t("Add a project first."), "info");
      return;
    }
    setComposer({
      projectId: project?.id ?? snapshot.projects[0].id,
      status: status ?? "todo",
    });
  }
  function newGoal() {
    if (project) setGoalComposer({ projectId: project.id });
  }
  useHintKey();
  useAppCommands({
    newTask: () => newTask(),
    newGoal,
    newProject: () => setProjectComposer({}),
    navigate: (next) => navigate(next, true),
    openProjectAt: (index) => {
      const target = snapshot?.projects[index];
      if (target) navigate({ kind: "project", id: target.id }, true);
    },
    setProjectMode: slideProjectTab,
    toggleBoardView: () => {
      setBoardView((view) => (view === "list" ? "kanban" : "list"));
      // On another tab of a project, show the board that just changed.
      if (project && mode !== "board") setProjectMode("board");
    },
    openShortcuts: () => setShortcutsOpen(true),
    openSearch: () => setSearch(true),
    openSwitcher: () => {
      if (snapshot?.projects.length) setSwitcher(true);
    },
    toggleSidebar: toggleNav,
    toggleGlobalNavigation,
    reload: () => void refresh(),
    back,
    forward: nav.forward,
    toggleFullPage: () => {
      if (selectedTask)
        changeSheetMode(sheetMode === "page" ? "sheet" : "page");
    },
    closeDetails: () => {
      if (globalNavigationOpen) closeGlobalNavigation(true);
      else if (selectedTask) closeDetails(true);
    },
  });
  function assignTask(task: Task, assignee: TaskAssignee) {
    return editTask({ projectId: task.projectId, assignee }, task.id)
      .then(() => refresh())
      .then(() =>
        notify(
          assignee === "agent"
            ? t("Task handed to the agent.")
            : t("The task is now yours."),
        ),
      )
      .catch((e) => notify(errorMessage(e), true));
  }

  function openTask(task: Task, activityEntry?: string) {
    if (data) rememberSearchItem(data.databasePath, "task", task.id);
    // From the project page or the Archive the task opens over it; anywhere else, over its board.
    const onPage =
      mode === "project" &&
      destination.kind === "project" &&
      destination.id === task.projectId;
    const activity = activityEntry
      ? { id: activityEntry, openedAt: performance.now() }
      : undefined;
    const card = document.activeElement;
    taskPreviewOrigin.current?.removeAttribute("data-task-preview-origin");
    taskPreviewOrigin.current = null;
    setGitFocus(null);
    if (destination.kind === "overview") {
      const showTask = () => {
        visit({
          destination: { kind: "project", id: task.projectId },
          mode: "board",
        });
        setSelected({
          id: task.id,
          activityEntry: activity,
          entryMotion: "overview",
        });
      };
      if (
        typeof document.startViewTransition !== "function" ||
        matchMedia("(prefers-reduced-motion: reduce)").matches
      ) {
        showTask();
      } else {
        const drawerOpen = document.querySelector(".dashboard-drawer[open]");
        startTransition(() => {
          addTransitionType(
            drawerOpen ? "task-overview-handoff" : "task-overview-open",
          );
          showTask();
        });
      }
      return;
    }
    visit({
      destination:
        destination.kind === "archive" && task.status === "done"
          ? destination
          : { kind: "project", id: task.projectId },
      mode: onPage ? "project" : "board",
    });
    if (
      mode === "board" &&
      project?.id === task.projectId &&
      !selectedTask &&
      card instanceof HTMLElement &&
      card.matches(".board .card") &&
      card.dataset.taskId === task.id &&
      !matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      taskPreviewOrigin.current = card;
      card.dataset.taskPreviewOrigin = "";
      startTransition(() => {
        addTransitionType("task-open");
        setSelected({ id: task.id, cardPreview: true });
      });
    } else {
      setSelected({
        id: task.id,
        activityEntry: activity,
        entryMotion:
          mode === "board" &&
          boardView === "list" &&
          project?.id === task.projectId
            ? "list"
            : undefined,
      });
    }
  }
  function openTaskGit(task: Task) {
    if (!closeDetails()) return;
    go({
      destination: { kind: "project", id: task.projectId },
      mode: "git",
    });
    setGitFocus(
      task.repositoryBranch
        ? { kind: "task", id: task.id }
        : task.commitHash
          ? { kind: "commit", id: task.commitHash }
          : { kind: "task", id: task.id },
    );
  }
  /** The goals a task can move to: its project's open ones, and none. */
  function goalMenuItems(task: Task): MenuItem[] {
    const setGoal = (goalId: string | null, done: string) =>
      void editTask({ projectId: task.projectId, goalId }, task.id)
        .then(() => refresh())
        .then(() => notify(done))
        .catch((e) => notify(errorMessage(e), true));
    return [
      ...data!.goals
        .filter(
          (g) =>
            g.projectId === task.projectId &&
            (g.completedAt === null || g.id === task.goalId),
        )
        .map((g) => ({
          label: g.name,
          icon: "target" as const,
          checked: g.id === task.goalId,
          onSelect: () =>
            g.id !== task.goalId &&
            setGoal(g.id, t("“{0}” moved to “{1}”.", [task.title, g.name])),
        })),
      {
        label: t("No goal"),
        icon: "goalEmpty" as const,
        checked: task.goalId === null,
        separated: true,
        onSelect: () =>
          task.goalId !== null &&
          setGoal(null, t("“{0}” left its goal.", [task.title])),
      },
    ];
  }
  function menuItems(task: Task) {
    const column = data!.tasks
      .filter((t) => t.projectId === task.projectId && t.status === task.status)
      .sort(byPosition);
    const owner = data!.projects.find((p) => p.id === task.projectId);
    return taskMenuItems(task, {
      documents: data!.documents.filter((d) => d.taskId === task.id),
      atTop: column[0]?.id === task.id,
      hasRepository: Boolean(owner?.repositoryPath),
      branchExists: Boolean(
        task.repositoryBranch &&
        (task.projectId !== project?.id ||
          !branches ||
          branches.includes(task.repositoryBranch)),
      ),
      onOpen: () => openTask(task),
      onOpenPage: () => {
        openTask(task);
        setSheetMode("page");
      },
      onMoveToTop: () => void move(task.id, task.status, null),
      onConclude: () => void move(task.id, "done", null),
      onMoveToStatus: () => taskMenu && setTaskStatusMenu(taskMenu),
      onMoveToGoal: data!.goals.some(
        (g) =>
          g.projectId === task.projectId &&
          (g.completedAt === null || g.id === task.goalId),
      )
        ? () => taskMenu && setTaskGoalMenu(taskMenu)
        : undefined,
      onAssign: (assignee) => void assignTask(task, assignee),
      onCopy: (value, done) =>
        void copyText(value).then(
          () => notify(done),
          () => notify(t("Couldn't copy."), true),
        ),
      onGit: () => openTaskGit(task),
      onOpenPullRequest: (url) =>
        void openUrl(url).catch((e) => notify(errorMessage(e), true)),
      onOpenNote: (path) => {
        if (closeDetails()) openNote(task.projectId, path);
      },
      onDelete: () => setTaskDelete(task),
    });
  }
  const onGoalShortcut = useEffectEvent((event: KeyboardEvent) => {
    if (!data || !project || (mode !== "board" && mode !== "project")) return;
    if (
      event.target instanceof Element &&
      event.target.closest("input,textarea,[contenteditable=true],dialog[open]")
    )
      return;
    if (
      document.querySelector('dialog[open],[role="menu"]:not([inert] *)') ||
      selectedTask
    )
      return;
    const mod = isMac ? event.metaKey : event.ctrlKey;
    if (
      mode === "board" &&
      mod &&
      event.shiftKey &&
      !event.altKey &&
      !(isMac ? event.ctrlKey : event.metaKey) &&
      (event.key === "ArrowLeft" || event.key === "ArrowRight")
    ) {
      event.preventDefault();
      event.stopImmediatePropagation();
      neighboringGoal(event.key === "ArrowLeft" ? -1 : 1);
      return;
    }
    const out =
      mod &&
      (event.code === "Minus" ||
        event.code === "NumpadSubtract" ||
        event.key === "-");
    const into = mod && (event.code === "Equal" || event.code === "NumpadAdd");
    if ((out && mode === "board") || (into && mode === "project")) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (out) showProjectPage();
      else enterLastGoal();
    }
  });
  useEffect(() => {
    const key = (event: KeyboardEvent) => onGoalShortcut(event);
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, []);
  const onGestureWheel = useEffectEvent((event: WheelEvent) => {
    if (
      event.defaultPrevented ||
      document.querySelector('dialog[open],[role="menu"]')
    )
      return;
    const switchPage =
      navigationGestures.mode === "swipe" &&
      gestureKeyHeld(event, navigationGestures.navigationKey);
    const boardScroll =
      !selectedTask &&
      project &&
      (mode === "board" || mode === "project") &&
      event.target instanceof Node &&
      pageContent.current?.contains(event.target) &&
      gestureKeyHeld(event, navigationGestures.boardKey);
    const action = switchPage ? "page" : boardScroll ? "board" : "";
    const gesture = wheelGesture.current;
    const now = performance.now();
    // Momentum arrives as more wheel events in the same burst, even after the page changes.
    if (action !== gesture.action || now - gesture.at > 220) {
      Object.assign(gesture, { action, x: 0, y: 0, reverse: 0, used: false });
    }
    gesture.at = now;
    if (!action) return;

    const deltaMode = event.deltaMode;
    const scale =
      deltaMode === 1 ? 16 : deltaMode === 2 ? window.innerHeight : 1;
    if (action === "board") {
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
      const out = mode === "board" && event.deltaY > 0;
      const into = mode === "project" && event.deltaY < 0;
      if (!gesture.used && !out && !into) return;
      event.preventDefault();
      if (gesture.used) return;
      gesture.used = true;
      if (out) showProjectPage();
      else enterLastGoal();
      return;
    }

    event.preventDefault();
    const threshold = 64;
    const dx = event.deltaX * scale;
    const dy = event.deltaY * scale;
    if (gesture.used) {
      const horizontal = Math.abs(gesture.x) > Math.abs(gesture.y);
      const direction = Math.sign(horizontal ? gesture.x : gesture.y);
      const step = (horizontal ? dx : dy) * direction;
      if (step > 0) gesture.reverse = 0;
      if (step < 0) gesture.reverse -= step;
      if (gesture.reverse < threshold) return;

      // A deliberate reversal starts another swipe without waiting for momentum to stop.
      const reversed = -direction * gesture.reverse;
      gesture.x = horizontal ? reversed : 0;
      gesture.y = horizontal ? 0 : reversed;
      gesture.reverse = 0;
    } else {
      gesture.x += dx;
      gesture.y += dy;
    }
    const major = Math.max(Math.abs(gesture.x), Math.abs(gesture.y));
    const minor = Math.min(Math.abs(gesture.x), Math.abs(gesture.y));
    if (major < threshold || major < minor * 1.5) return;
    gesture.used = moveByGesture(gesture.x, gesture.y);
    if (!gesture.used) {
      gesture.x = 0;
      gesture.y = 0;
    }
  });
  useEffect(() => {
    const frame = windowFrame.current;
    const wheel = (event: WheelEvent) => onGestureWheel(event);
    frame?.addEventListener("wheel", wheel, { passive: false });
    return () => frame?.removeEventListener("wheel", wheel);
  }, [hasPage]);
  useLayoutEffect(() => {
    const target = goalZoom.current;
    goalZoom.current = null;
    if (mode === "project" && target?.mode === mode)
      revealBoardPreview(target.id);
  }, [mode]);
  useLayoutEffect(() => {
    const content = pageContent.current;
    if (!content) return;
    const previous = previousPage.current;
    previousPage.current = {
      key: pageKey,
      goal: boardGoalScope,
      overviewFilter,
      boardView,
    };
    if (!previous) {
      const sidebar = content
        .closest(".window-body")
        ?.querySelector(".sidebar:not(.is-collapsed)");
      if (sidebar) {
        const finish = () => sidebar.classList.remove("sidebar-startup");
        sidebar.classList.add("sidebar-startup");
        const [animation] = sidebar.getAnimations();
        if (animation) void animation.finished.then(finish, finish);
        else finish();
      }
    }
    const goalChanged =
      previous != null &&
      previous.goal !== null &&
      boardGoalScope !== null &&
      previous.goal !== boardGoalScope;
    const boardViewChanged =
      boardGoalScope !== null &&
      previous?.boardView !== boardView &&
      content.querySelector(
        ":scope > .goal-board-surface :is(.board, .work-list)",
      );
    if (
      previous?.key === pageKey &&
      !goalChanged &&
      !boardViewChanged &&
      previous.overviewFilter === overviewFilter
    )
      return;
    // History and Notes reveal their blocks as their own data becomes available.
    if (content.querySelector(":scope > :is(.git-page, .notes)")) return;

    const blocks = content.querySelectorAll(
      `:scope > .page > .page-inner > :not(.project-goals),
       :scope > .project-page > .page-inner > .project-goals > *,
       :scope > .goal-board-surface .board > .column,
       :scope > .goal-board-surface .work-list > *`,
    );
    return animatePageReveal(blocks.length ? blocks : content.children);
  }, [hasPage, pageKey, mode, boardGoalScope, overviewFilter, boardView]);
  useEffect(() => {
    if (mode !== "board" || destination.kind !== "project") return;
    const id = filters[destination.id]?.goal;
    if (id !== undefined && id !== "*") store(lastGoalKey(destination.id), id);
  }, [destination, filters, mode]);
  const workspaceComposer = workspaces.composer && (
    <WorkspaceComposer
      workspace={edited}
      workspaces={workspaces.list?.workspaces ?? []}
      onClose={() => workspaces.setComposer(null)}
      onSubmit={async (name, color, icon) => {
        if (edited) {
          workspaces.setList(
            await editWorkspace(edited.path, name, color, icon),
          );
          workspaces.setComposer(null);
        } else workspaces.enter(await createWorkspace(name, color, icon));
      }}
    />
  );
  if (!data)
    return (
      <>
        <Startup
          error={error}
          onRetry={refresh}
          onCreateWorkspace={
            workspaces.list?.pinned
              ? undefined
              : () => workspaces.setComposer({})
          }
        />
        {workspaceComposer}
      </>
    );
  // A new project gets the color fewest projects use.
  const colorUse = projectHues.map(
    (_, hue) => data.projects.filter((p) => p.color === hue).length,
  );
  const nextColor = colorUse.indexOf(Math.min(...colorUse));
  const boardTasks = project
    ? data.tasks.filter((t) => t.projectId === project.id)
    : [];
  const storedFilter = project
    ? { ...defaultFilter, ...filters[project.id] }
    : defaultFilter;
  const projectGoals = project
    ? orderGoals(
        data.goals.filter((g) => g.projectId === project.id),
        data.tasks,
      )
    : [];
  // Done tasks leave the board for the Archive.
  const projectTasks = boardTasks.filter((t) => t.status !== "done");
  // A deleted goal no longer filters anything.
  const activeGoal = projectGoals.find((g) => g.id === storedFilter.goal);
  // The filters offer the selected goal's tasks, including done ones when it is concluded.
  const filterTasks = activeGoal
    ? boardTasks.filter(
        (t) =>
          t.goalId === activeGoal.id &&
          (t.status === "done") === (activeGoal.completedAt != null),
      )
    : projectTasks;
  const projectStages = project
    ? (data.flowStages ?? []).filter((stage) => stage.projectId === project.id)
    : [];
  const filter = {
    ...storedFilter,
    goal: activeGoal || storedFilter.goal === "" ? storedFilter.goal : "*",
  };
  const inScope = (t: Task) =>
    filter.goal === "*" || (t.goalId ?? "") === filter.goal;
  /** What the filter bar keeps; the board dims the rest, the list leaves it out. */
  const matches = (t: Task) =>
    matchesFilter(t, filter, projectStages, profiles);
  const scopeTasks = projectTasks.filter(inScope);
  const goalBoardId =
    activeGoal && goalStage(activeGoal, boardTasks) === "started"
      ? activeGoal.id
      : filter.goal === "" || filter.goal === "*"
        ? filter.goal
        : null;
  const visibleTasks = scopeTasks.filter(matches);
  const concludedTasks = boardTasks
    .filter((t) => t.status === "done" && inScope(t) && matches(t))
    .sort(
      (a, b) => (b.archivedAt ?? b.updatedAt) - (a.archivedAt ?? a.updatedAt),
    );
  // A concluded goal with nothing left open shows its recap instead of empty columns. It is
  // judged on the whole goal, so narrowing the filters narrows the recap, not swaps it out.
  const inGoal = (t: Task) => t.goalId === activeGoal?.id;
  const recapGoal =
    activeGoal?.completedAt != null && !projectTasks.some(inGoal)
      ? { ...activeGoal, completedAt: activeGoal.completedAt }
      : null;
  /** Reopens a goal, asking first what happens to its done tasks when it has any. */
  const reopenGoal = (goal: Goal) => {
    if (data.tasks.some((t) => t.goalId === goal.id && t.status === "done"))
      return setGoalReopen(goal);
    void completeGoal(goal, false)
      .then(() => refresh())
      .then(() => notify(t("Goal “{0}” reopened.", [goal.name])))
      .catch((e) => notify(errorMessage(e), true));
  };
  /** The project page, where concluded goals stay in their place among the versions. */
  const showConcluded = () => {
    if (project) showProjectPage();
  };
  /** Another goal closes the open task first, and keeps it when it has unsaved edits. */
  const changeFilter = (patch: Partial<BoardFilter>) => {
    if (!project) return;
    const goalChanged = patch.goal !== undefined && patch.goal !== filter.goal;
    if (goalChanged && !closeDetails()) return;
    const apply = () =>
      setFilters((v) => ({ ...v, [project.id]: { ...filter, ...patch } }));
    if (
      mode === "board" &&
      goalChanged &&
      typeof document.startViewTransition === "function" &&
      !matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      startTransition(() => {
        addTransitionType("page-switch");
        apply();
      });
    } else apply();
  };
  function openProjectStatus(status: TaskStatus) {
    if (!project || !closeDetails()) return;
    if (status === "done") {
      setArchiveView({ ...defaultArchiveView, projectId: project.id });
      navigate({ kind: "archive" });
      return;
    }
    const stages = projectStages
      .filter((stage) => stage.status === status)
      .map((stage) => stage.id);
    setFilters((value) => ({
      ...value,
      [project.id]: {
        ...defaultFilter,
        stages: stages.length ? stages : [`status:${status}`],
      },
    }));
    setProjectMode("board");
  }
  function enterGoal(id: string) {
    if (!project || !closeDetails()) return;
    const open = () => {
      if (data) rememberSearchItem(data.databasePath, "goal", id);
      if (id === "*") store(lastGoalKey(project.id), id);
      setFilters((value) => ({
        ...value,
        [project.id]: {
          ...(id === "*" || id === "" ? defaultFilter : filter),
          goal: id,
        },
      }));
      setProjectMode("board");
    };
    if (mode === "project") zoomGoal(id, "board", open);
    else open();
  }
  function enterLastGoal() {
    if (!project) return;
    const current = filter.goal === "*" ? null : filter.goal;
    const last = stored(lastGoalKey(project.id));
    const remembered =
      last === "*" || last === ""
        ? last
        : projectGoals.find((item) => item.id === last)?.id;
    enterGoal(
      current ??
        remembered ??
        overviewGoals(projectGoals).find((item) => item.completedAt === null)
          ?.id ??
        (projectTasks.some((task) => task.goalId === null) ? "" : "*"),
    );
  }
  const topbarGoal: TopbarGoal | undefined =
    project && mode === "board" && activeGoal
      ? (() => {
          const progress = goalProgress(activeGoal, data.tasks);
          const items: MenuItem[] = [
            ...goalChoices(
              projectGoals,
              activeGoal.id,
              (id) => changeFilter({ goal: id }),
              {
                recent: 3,
                onShowAll: showConcluded,
                onNew: () => setGoalComposer({ projectId: project.id }),
              },
            ),
            {
              label: t("Edit goal…"),
              icon: "pencil" as const,
              separated: true,
              pinned: true,
              onSelect: () =>
                setGoalComposer({ projectId: project.id, goal: activeGoal }),
            },
            {
              label: t("Show every task"),
              icon: "board" as const,
              pinned: true,
              onSelect: () => changeFilter({ goal: "*" }),
            },
            ...(activeGoal.completedAt !== null
              ? [
                  {
                    label: t("Reopen goal"),
                    icon: "arrowUp" as const,
                    pinned: true,
                    onSelect: () => reopenGoal(activeGoal),
                  },
                ]
              : progress.total > 0 && progress.done === progress.total
                ? [
                    {
                      label: t("Conclude goal…"),
                      icon: "check" as const,
                      pinned: true,
                      onSelect: () => setGoalComplete(activeGoal),
                    },
                  ]
                : []),
            {
              label: t("Delete goal…"),
              icon: "trash" as const,
              danger: true,
              separated: true,
              pinned: true,
              onSelect: () => setGoalDelete(activeGoal),
            },
          ];
          return {
            name: activeGoal.name,
            version: activeGoal.version,
            done: progress.done,
            total: progress.total,
            items,
            search: goalSearch(projectGoals),
          };
        })()
      : undefined;
  async function moveBoardTask(
    id: string,
    status: TaskStatus,
    afterId: string | null,
    stageId?: string,
  ) {
    if (!project) return;
    const task = data!.tasks.find((item) => item.id === id);
    try {
      if (task && stageId && taskStage(task, projectStages)?.id !== stageId) {
        // Ordering follows the visible stage, including cards from other goals.
        const neighbour = data!.tasks.find((item) => item.id === afterId);
        const fits =
          neighbour && taskStage(neighbour, projectStages)?.id === stageId;
        await moveFlowTask(task, stageId, fits ? afterId : null);
        setLandedId(id);
        await refresh();
        return;
      }
      await move(id, status, afterId);
    } catch (error) {
      notify(errorMessage(error), true);
    }
  }
  function neighboringGoal(offset: number) {
    const ordered = [
      "*",
      ...openOverviewGoals(projectGoals).map(({ id }) => id),
    ];
    const index = Math.max(0, ordered.indexOf(filter.goal));
    const next = ordered[index + offset];
    if (!next) return;
    if (data && next !== "*")
      rememberSearchItem(data.databasePath, "goal", next);
    changeFilter({ goal: next });
  }
  // Order the sheet steps through: the visible board, column by column, or the Archive.
  const sequence = project
    ? (boardView === "list"
        ? (["review", "inProgress", "todo", "backlog"] as const)
        : boardStatuses
      ).flatMap((status) =>
        [...visibleTasks]
          .sort(byPosition)
          .filter((task) => task.status === status),
      )
    : destination.kind === "archive"
      ? archiveSections(data.tasks, data.goals, archiveView).flatMap(
          (section) => section.groups.flatMap((group) => group.tasks),
        )
      : [];
  const selectedIndex = selectedTask ? sequence.indexOf(selectedTask) : -1;
  const step = (offset: number) => {
    const target = sequence[selectedIndex + offset];
    return selectedIndex >= 0 && target
      ? () => {
          rememberSearchItem(data.databasePath, "task", target.id);
          setSelected({ id: target.id, entryMotion: selected?.entryMotion });
        }
      : undefined;
  };
  const openCounts: Record<string, number> = {};
  for (const task of data.tasks)
    if (task.status !== "done")
      openCounts[task.projectId] = (openCounts[task.projectId] ?? 0) + 1;
  const boardGoal: TopbarGoal = topbarGoal ?? {
    name: t(filter.goal === "" ? "Tasks without a goal" : "Every task"),
    version: null,
    done: 0,
    total: 0,
    items: [
      ...goalChoices(
        projectGoals,
        filter.goal,
        (id) => changeFilter({ goal: id }),
        { recent: 3, onShowAll: showConcluded, onNew: newGoal },
      ),
      {
        label: t("Show every task"),
        icon: "board",
        pinned: true,
        onSelect: () => changeFilter({ goal: "*" }),
      },
    ],
    search: goalSearch(projectGoals),
  };
  const crumbs: Crumb[] = project
    ? reading
      ? [{ label: diffTitle }]
      : mode === "board"
        ? []
        : [
            {
              label: project.name,
              project,
              onClick: () => go({ destination, mode: "project" }),
            },
          ]
    : [
        {
          label:
            destination.kind === "archive"
              ? t("Archive")
              : destination.kind === "preferences"
                ? t("Preferences")
                : destination.kind === "notes"
                  ? t("Vaults")
                  : destination.kind === "agents"
                    ? t("Agents")
                    : t("Overview"),
          onClick: () => closeDetails(),
        },
      ];
  if (selectedTask && sheetMode === "page")
    crumbs.push({ label: selectedTask.title });
  const content = (
    <AgentProfilesContext.Provider value={profiles}>
      <div
        className="window"
        ref={windowFrame}
        onPointerDownCapture={startNavigationDrag}
        onPointerUp={endNavigationDrag}
        onLostPointerCapture={(event) => {
          if (navigationDrag.current?.pointerId === event.pointerId)
            navigationDrag.current = null;
        }}
      >
        <Topbar
          sidebarExpanded={inPreferences || sidebarExpanded}
          canBack={Boolean(selectedTask) || reading || canBack}
          canForward={canForward}
          crumbs={crumbs}
          goal={project && !reading && mode === "board" ? boardGoal : undefined}
          goalProject={project ?? undefined}
          createMenu={[
            {
              label: t("New task"),
              keys: shortcuts.newTask,
              disabled: data.projects.length === 0,
              hint:
                data.projects.length === 0
                  ? t("Add a project first.")
                  : undefined,
              onSelect: () => newTask(),
            },
            {
              label: t("New goal"),
              keys: shortcuts.newGoal,
              disabled: !project,
              onSelect: newGoal,
            },
            {
              label: t("New project…"),
              keys: shortcuts.newProject,
              onSelect: () => setProjectComposer({}),
            },
          ]}
          onToggleSidebar={toggleNav}
          onSidebarPointerEnter={
            canPreviewSidebar ? showSidebarPreview : undefined
          }
          onBack={back}
          onForward={nav.forward}
          onSearch={() => setSearch(true)}
          pages={
            <>
              {project && (
                <ViewTransition
                  default="none"
                  enter="topbar-controls-in"
                  exit="topbar-controls-out"
                >
                  <ProjectPages value={mode} onChange={slideProjectTab} />
                </ViewTransition>
              )}
              {destination.kind === "notes" && (
                <ViewTransition
                  default="none"
                  enter="topbar-controls-in"
                  exit="topbar-controls-out"
                >
                  <Segmented
                    className="project-page-tabs"
                    size="small"
                    label={t("Vault view")}
                    value={vaultView}
                    onChange={slideVaultTab}
                    options={[
                      { value: "notes", label: t("Notes") },
                      { value: "folders", label: t("Folders") },
                    ]}
                  />
                </ViewTransition>
              )}
              <div className="topbar-notices" ref={setNoticeHost}>
                {connectionMessage && (
                  <ConnectionNotice
                    centered={!project && destination.kind !== "notes"}
                    message={connectionMessage}
                    onRefresh={refresh}
                  />
                )}
                <UpdateNotices
                  availableVersion={
                    updater.updateNoticeDismissed
                      ? null
                      : (updater.availableUpdate?.version ?? null)
                  }
                  installing={updater.installing}
                  readyToRestart={updater.readyToRestart}
                  installError={updater.installError}
                  onRestart={() =>
                    void updater
                      .restart()
                      .catch((e) => notify(errorMessage(e), true))
                  }
                  restartNotice={
                    updater.restartNotice || Boolean(workspaces.list?.organized)
                  }
                  onDismissRestart={() => {
                    updater.dismissRestartNotice();
                    // Moving the workspaces into folders also asks agents to reconnect, once.
                    if (workspaces.list?.organized)
                      void dismissOrganized().then(
                        workspaces.setList,
                        () => {},
                      );
                  }}
                  onDismissUpdate={updater.dismissUpdate}
                  onInstall={() => void updater.install().catch(() => {})}
                  onReleaseNotes={() =>
                    void openUrl(
                      "https://github.com/builtbyajax/Trama/releases/latest",
                    ).catch((e) => notify(errorMessage(e), true))
                  }
                />
              </div>
            </>
          }
          views={
            project && !reading && mode === "board" ? (
              <ViewTransition
                key="board"
                default="none"
                enter="topbar-controls-in"
                exit="topbar-controls-out"
              >
                <div className="topbar-board-views">
                  <BoardViews value={boardView} onChange={setBoardView} />
                </div>
              </ViewTransition>
            ) : destination.kind === "overview" && data.projects.length > 0 ? (
              <ViewTransition
                key="overview"
                default="none"
                enter="topbar-controls-in"
                exit="topbar-controls-out"
              >
                <OverviewFilters
                  projects={data.projects}
                  projectId={overviewProjectId}
                  period={overviewPeriod}
                  onProject={(id) =>
                    setOverviewScope({ database: data.databasePath, id })
                  }
                  onPeriod={setOverviewPeriod}
                />
              </ViewTransition>
            ) : undefined
          }
        />
        <div
          className={`window-body ${destination.kind !== "preferences" && !sidebarVisible ? "sidebar-hidden" : ""}`}
        >
          {destination.kind === "preferences" ? (
            <PreferencesNav
              section={destination.section ?? "general"}
              updateAvailable={Boolean(updater.availableUpdate)}
              // Sections replace each other in place, so the topbar's Back leaves Preferences.
              onSection={(section) =>
                replace(
                  { ...place, destination: { kind: "preferences", section } },
                  true,
                )
              }
            />
          ) : (
            <ViewTransition
              default="none"
              update={{
                "tab-slide-forward": "sidebar-tab-forward",
                "tab-slide-back": "sidebar-tab-back",
                default: "none",
              }}
            >
              <Sidebar
                projects={data.projects}
                reviewCounts={Object.fromEntries(
                  data.projects.map((project) => [
                    project.id,
                    data.tasks.filter(
                      (task) =>
                        task.projectId === project.id &&
                        task.status === "review",
                    ).length,
                  ]),
                )}
                agentCounts={Object.fromEntries(
                  data.projects.map((project) => [
                    project.id,
                    data.tasks.filter(
                      (task) =>
                        task.projectId === project.id && isAgentWorking(task),
                    ).length,
                  ]),
                )}
                workingCount={data.tasks.filter(isAgentWorking).length}
                updateAvailable={updater.updateNoticeDismissed}
                destination={destination}
                onNavigate={(next) => navigate(next, true)}
                onAddProject={() => setProjectComposer({})}
                onEditProject={(project) => setProjectComposer({ project })}
                onDeleteProject={setProjectDelete}
                onMoveProject={setProjectMove}
                workspace={
                  workspaces.list && (
                    <WorkspaceButton
                      list={workspaces.list}
                      rail={false}
                      menuEnabled={!hasLocalSidebar || globalNavigationOpen}
                      onSwitch={workspaces.switchTo}
                      onEdit={(workspace) =>
                        workspaces.setComposer({ workspace })
                      }
                      onCreate={() => workspaces.setComposer({})}
                      onOpen={workspaces.open}
                      onManage={() => navigate({ kind: "preferences" }, true)}
                      onMenuOpenChange={setWorkspaceMenuOpen}
                    />
                  )
                }
                onShortcuts={() => setShortcutsOpen(true)}
                rail={false}
                collapsed={!sidebarVisible}
                preview={previewingSidebar || globalNavigationOpen}
                globalNavigation={globalNavigationOpen}
                historyHost={historyAside ? setHistoryHost : undefined}
                width={sidebarWidth}
                onWidth={setSidebarWidth}
                notes={
                  notesAside
                    ? {
                        project: notesAside,
                        host: setNotesHost,
                        onBack: () => setProjectMode("project"),
                      }
                    : undefined
                }
              />
            </ViewTransition>
          )}
          <main className="island">
            <div className="project-body">
              <ViewTransition
                default="none"
                update={{
                  "page-switch": "page-switch",
                  "tab-slide-forward": "tab-slide-forward",
                  "tab-slide-back": "tab-slide-back",
                  default: "none",
                }}
              >
                <div className="content" ref={pageContent}>
                  {project && !reading && (
                    <ProjectHeader
                      onEditFlow={() => setStageTool({ kind: "flow" })}
                      boardView={boardView}
                      onListControlsHost={setListControlsHost}
                      stages={projectStages}
                      tasks={filterTasks}
                      areas={areaNames(data.areas ?? [], project.id)}
                      mode={mode}
                      filter={filter}
                      onFilter={changeFilter}
                      onManageLabels={setLabelsManager}
                    />
                  )}
                  {project && mode === "notes" ? (
                    project.documentsFolder ? (
                      <NotesView
                        key={`${project.id}:${project.documentsFolder}`}
                        projectId={project.id}
                        root={project.documentsFolder}
                        documents={data.documents.filter((d) =>
                          data.tasks.some(
                            (t) =>
                              t.id === d.taskId && t.projectId === project.id,
                          ),
                        )}
                        tasks={data.tasks}
                        revision={revision}
                        openRequest={
                          noteRequest?.projectId === project.id
                            ? noteRequest
                            : null
                        }
                        onOpenRequestHandled={clearNoteRequest}
                        listHost={notesAside ? notesHost : undefined}
                        onFolderStatus={setNotesStatus}
                        onOpenTask={openTask}
                        onChanged={() => void refresh()}
                        notify={notify}
                      />
                    ) : (
                      <ProjectNotesSetup
                        project={project}
                        onSaved={() => void refresh()}
                        notify={notify}
                      />
                    )
                  ) : project ? (
                    mode === "project" ? (
                      <ProjectPage
                        tasks={boardTasks}
                        goals={projectGoals}
                        stages={projectStages}
                        boardView={boardView}
                        onOpenTask={openTask}
                        onSendTask={(task) => assignTask(task, "agent")}
                        onOpenGoal={enterGoal}
                        onOpenStatus={openProjectStatus}
                        onNewGoal={newGoal}
                        onEditGoal={(goal) =>
                          setGoalComposer({ projectId: project.id, goal })
                        }
                        onCompleteGoal={setGoalComplete}
                        onReopenGoal={reopenGoal}
                        onDeleteGoal={setGoalDelete}
                        onArchive={() => navigate({ kind: "archive" })}
                      />
                    ) : mode === "board" ? (
                      <GoalBoardTransition goalId={goalBoardId}>
                        <div className="goal-board-surface">
                          {recapGoal ? (
                            <GoalRecap
                              goal={recapGoal}
                              tasks={concludedTasks}
                              filter={filter}
                              onOpen={openTask}
                              onArchive={() => navigate({ kind: "archive" })}
                              onFilter={changeFilter}
                            />
                          ) : boardView === "list" ? (
                            <BoardList
                              controlsHost={listControlsHost}
                              key={project.id}
                              projectId={project.id}
                              stages={projectStages}
                              activeGoal={activeGoal ?? undefined}
                              tasks={visibleTasks}
                              goals={projectGoals}
                              landedId={landedId}
                              selectedId={selectedTask?.id}
                              menuId={taskMenu?.task.id}
                              onMenu={setTaskMenu}
                              onOpen={openTask}
                            />
                          ) : (
                            <Board
                              key={project.id}
                              columnWidth={boardColumnWidth}
                              matches={matches}
                              projectId={project.id}
                              tasks={scopeTasks}
                              stages={projectStages}
                              branches={branches}
                              goals={activeGoal ? [] : projectGoals}
                              landedId={landedId}
                              selectedId={selectedTask?.id}
                              menuId={taskMenu?.task.id}
                              onMenu={setTaskMenu}
                              onMove={moveBoardTask}
                              onOpen={openTask}
                              concluded={concludedTasks}
                              onArchive={() => navigate({ kind: "archive" })}
                              onColumnMenu={(stage, trigger) =>
                                setStageTool((current) =>
                                  (current?.kind === "menu" ||
                                    current?.kind === "status") &&
                                  current.stage.id === stage.id
                                    ? null
                                    : { kind: "menu", stage, trigger },
                                )
                              }
                              columnMenuId={
                                stageTool?.kind === "menu" ||
                                stageTool?.kind === "status"
                                  ? stageTool.stage.id
                                  : null
                              }
                              onNewTask={() => newTask()}
                            />
                          )}
                        </div>
                      </GoalBoardTransition>
                    ) : mode === "git" ? (
                      <GitProject
                        key={JSON.stringify([
                          project.id,
                          project.repositoryPath,
                        ])}
                        project={project}
                        tasks={data.tasks}
                        revision={revision}
                        focus={gitFocus}
                        listHost={historyAside ? historyHost : undefined}
                        listHidden={!sidebarExpanded}
                        diffOpen={diffTitle !== null}
                        onDiff={setDiffTitle}
                        onRepositoryStatus={setRepositoryStatus}
                        notify={notify}
                        onEditProject={() => setProjectComposer({ project })}
                        onOpenTask={openTask}
                        onRefresh={() => void refresh()}
                      />
                    ) : null
                  ) : destination.kind === "archive" ? (
                    <ArchivePage
                      tasks={data.tasks}
                      goals={data.goals}
                      projects={data.projects}
                      view={archiveView}
                      onView={(patch) =>
                        setArchiveView((v) => ({ ...v, ...patch }))
                      }
                      selectedId={selectedTask?.id}
                      menuId={taskMenu?.task.id}
                      onMenu={setTaskMenu}
                      onOpen={openTask}
                      onOpenProject={(id) => navigate({ kind: "project", id })}
                      onOpenGoal={(goal) =>
                        openGoalBoard(goal.projectId, goal.id)
                      }
                    />
                  ) : destination.kind === "agents" ? (
                    <AgentsPage
                      profiles={data.agentProfiles}
                      tasks={data.tasks}
                      projects={data.projects}
                      highlight={destination.id}
                      onOpen={openTask}
                      onChanged={() => void refresh()}
                      onSetup={() =>
                        navigate({ kind: "preferences", section: "agent" })
                      }
                      onPick={(id) =>
                        setPlace({ destination: { kind: "agents", id }, mode })
                      }
                      notify={notify}
                    />
                  ) : destination.kind === "notes" ? (
                    <Vaults
                      projects={data.projects}
                      tasks={data.tasks}
                      documents={data.documents}
                      revision={revision}
                      view={vaultView}
                      onView={slideVaultTab}
                      onOpen={openNote}
                      onChanged={() => void refresh()}
                      notify={notify}
                    />
                  ) : destination.kind === "preferences" ? (
                    <Preferences
                      section={destination.section ?? "general"}
                      data={data}
                      workspaces={workspaces.list}
                      onEditWorkspace={(workspace) =>
                        workspaces.setComposer({ workspace })
                      }
                      onLeaveWorkspace={(workspace, mode) =>
                        setWorkspaceLeave({ workspace, mode })
                      }
                      notify={notify}
                      cardFields={cardFields}
                      onCardFields={setCardFields}
                      navigationGestures={navigationGestures}
                      onNavigationGestures={setNavigationGestures}
                      boardColumnWidth={boardColumnWidth}
                      onBoardColumnWidth={setBoardColumnWidth}
                      onEdit={(project) => setProjectComposer({ project })}
                      onAddProject={() => setProjectComposer({})}
                      updater={updater}
                    />
                  ) : data.projects.length === 0 ? (
                    <div className="empty-state">
                      <BrandMark size={44} />
                      <strong>{t("No projects yet")}</strong>
                      <p>
                        {t(
                          "Each project has its own task queue and, if you want, a Git repository to look into.",
                        )}
                      </p>
                      <button
                        className="button primary"
                        onClick={() => setProjectComposer({})}
                      >
                        <span className="button-label">{t("Add project")}</span>
                      </button>
                    </div>
                  ) : (
                    <Overview
                      key={data.databasePath}
                      projects={data.projects}
                      tasks={data.tasks}
                      goals={data.goals}
                      revision={revision}
                      projectId={overviewProjectId}
                      period={overviewPeriod}
                      onOpenGoal={(goal) =>
                        openGoalBoard(goal.projectId, goal.id)
                      }
                      onOpenProject={(id) => navigate({ kind: "project", id })}
                      onOpenTask={openTask}
                    />
                  )}
                </div>
              </ViewTransition>
            </div>
            {selectedTask && (
              <TaskSheet
                key={`${selectedTask.id}:${selected?.activityEntry?.openedAt ?? ""}`}
                task={selectedTask}
                activityEntry={selected?.activityEntry?.id}
                project={data.projects.find(
                  (p) => p.id === selectedTask.projectId,
                )}
                categories={categoryNames(
                  data.categories,
                  selectedTask.projectId,
                )}
                areas={areaNames(data.areas, selectedTask.projectId)}
                branches={sheetBranches}
                goals={data.goals.filter(
                  (g) => g.projectId === selectedTask.projectId,
                )}
                onOpenNote={(path) => {
                  if (closeDetails()) openNote(selectedTask.projectId, path);
                }}
                mode={sheetMode}
                cardPreview={selected?.cardPreview}
                entryMotion={selected?.entryMotion}
                backLabel={
                  !project && destination.kind === "archive"
                    ? t("Archive")
                    : t("Board")
                }
                position={
                  selectedIndex >= 0
                    ? { index: selectedIndex, total: sequence.length }
                    : undefined
                }
                closeGuard={closeGuard}
                onPrevious={step(-1)}
                onNext={step(1)}
                onMode={changeSheetMode}
                onClose={() => closeDetails(true)}
                onChanged={() => void refresh()}
                onDeleted={(task) => {
                  closeGuard.current = null;
                  setSelected(null);
                  setSheetMode("sheet");
                  notify(t("“{0}” was deleted.", [task.title]));
                }}
                onGit={(focus) => {
                  if (!closeDetails()) return;
                  go({
                    destination: {
                      kind: "project",
                      id: selectedTask.projectId,
                    },
                    mode: "git",
                  });
                  setGitFocus(focus);
                }}
              />
            )}
          </main>
        </div>
        <Tooltips />
        <div className="hint-pill" aria-hidden="true">
          <kbd>{shortcutLabel(["mod"])}</kbd>
          {t("Release to hide.")} {shortcutLabel(shortcuts.help)}{" "}
          {t("shows all shortcuts.")}
        </div>
        {toast && (
          <div
            key={toast.id}
            className={toast.leaving ? "toast leaving" : "toast"}
            data-tone={toast.tone}
            role={toast.tone === "error" ? "alert" : "status"}
            onMouseEnter={hold}
            onMouseLeave={release}
            onFocus={hold}
            onBlur={release}
          >
            <Icon
              name={
                toast.tone === "error"
                  ? "warning"
                  : toast.tone === "info"
                    ? "info"
                    : "check"
              }
              size={14}
            />
            <span className="toast-message">{toast.text}</span>
            {toast.action && (
              <button
                type="button"
                className="toast-action"
                onClick={() => {
                  dismiss();
                  toast.action!.run();
                }}
              >
                <span className="button-label">{toast.action.label}</span>
              </button>
            )}
            {toast.action && <ToastCountdown duration={toast.duration} />}
          </div>
        )}
        {composer && (
          <TaskComposer
            {...composer}
            goalId={
              project?.id === composer.projectId && activeGoal
                ? activeGoal.id
                : null
            }
            projects={snapshot!.projects}
            categories={snapshot!.categories}
            goals={snapshot!.goals.filter((g) => g.completedAt === null)}
            onClose={() => setComposer(null)}
            onSaved={(task) => {
              setComposer(null);
              setFilters((state) => ({
                ...state,
                [task.projectId]: {
                  ...(state[task.projectId] ?? defaultFilter),
                  goal: task.goalId ?? "",
                },
              }));
              go({
                destination: { kind: "project", id: task.projectId },
                mode: "board",
              });
              setLandedId(task.id);
              void refresh();
            }}
          />
        )}
        {projectComposer && (
          <ProjectComposer
            {...projectComposer}
            defaultColor={nextColor}
            onClose={() => setProjectComposer(null)}
            onDelete={(p) => {
              setProjectComposer(null);
              setProjectDelete(p);
            }}
            onSaved={(p) => {
              setProjectComposer(null);
              if (!projectComposer.project)
                go({
                  destination: { kind: "project", id: p.id },
                  mode: "board",
                });
              void refresh();
            }}
          />
        )}
        {taskMenu && (
          <ContextMenu
            x={taskMenu.x}
            y={taskMenu.y}
            label={taskMenuLabel(taskMenu.task)}
            items={menuItems(
              data.tasks.find((t) => t.id === taskMenu.task.id) ??
                taskMenu.task,
            )}
            onClose={(restoreFocus) => {
              if (restoreFocus) taskMenu.trigger.focus();
              setTaskMenu(null);
            }}
          />
        )}
        {taskDelete && (
          <TaskDelete
            task={taskDelete}
            projectName={
              data.projects.find((p) => p.id === taskDelete.projectId)?.name
            }
            onBefore={() => {
              // The open sheet would try to save the task it no longer has.
              if (selectedTask?.id === taskDelete.id) {
                closeGuard.current = null;
                setSelected(null);
                setSheetMode("sheet");
              }
            }}
            onClose={() => setTaskDelete(null)}
            onDeleted={(deleted) => {
              setTaskDelete(null);
              notify(t("“{0}” was deleted.", [deleted.title]));
              void refresh();
            }}
          />
        )}
        {stageTool && project && (
          <StageTools
            tool={stageTool}
            projectId={project.id}
            stages={projectStages}
            tasks={data.tasks.filter((task) => task.projectId === project.id)}
            onTool={setStageTool}
            onChanged={refresh}
            notify={notify}
          />
        )}
        {taskStatusMenu && (
          <ContextMenu
            x={taskStatusMenu.x}
            y={taskStatusMenu.y}
            // From the Archive a task only goes back to a stage of the board.
            label={
              taskStatusMenu.task.status === "done"
                ? t("Reopen in stage")
                : t("Move to stage")
            }
            heading={
              taskStatusMenu.task.status === "done"
                ? t("Reopen in stage")
                : t("Move to stage")
            }
            items={(taskStatusMenu.task.status === "done"
              ? boardStatuses
              : [...boardStatuses, "done" as const]
            ).map((status) => {
              const task =
                data.tasks.find((t) => t.id === taskStatusMenu.task.id) ??
                taskStatusMenu.task;
              return {
                label: statusTitle[status],
                leading:
                  status === "done" ? undefined : (
                    <StatusIcon status={status} />
                  ),
                icon: status === "done" ? ("check" as const) : undefined,
                checked: task.status === status,
                separated: status === "done",
                onSelect: () =>
                  task.status !== status && void move(task.id, status, null),
              };
            })}
            onClose={(restoreFocus) => {
              if (restoreFocus) taskStatusMenu.trigger.focus();
              setTaskStatusMenu(null);
            }}
          />
        )}
        {taskGoalMenu && (
          <ContextMenu
            x={taskGoalMenu.x}
            y={taskGoalMenu.y}
            label={t("Move to goal")}
            heading={t("Move to goal")}
            items={goalMenuItems(
              data.tasks.find((t) => t.id === taskGoalMenu.task.id) ??
                taskGoalMenu.task,
            )}
            onClose={(restoreFocus) => {
              if (restoreFocus) taskGoalMenu.trigger.focus();
              setTaskGoalMenu(null);
            }}
          />
        )}
        {goalComposer && (
          <GoalComposer
            {...goalComposer}
            versions={[
              ...new Set(
                data!.goals.flatMap((g) =>
                  g.projectId === goalComposer.projectId && g.version
                    ? [g.version]
                    : [],
                ),
              ),
            ]}
            onClose={() => setGoalComposer(null)}
            onSaved={(goal) => {
              const created = !goalComposer.goal;
              setGoalComposer(null);
              notify(
                created
                  ? t("Goal “{0}” created.", [goal.name])
                  : t("Goal saved."),
              );
              void refresh();
            }}
          />
        )}
        {goalComplete && (
          <GoalComplete
            goal={goalComplete}
            onClose={() => setGoalComplete(null)}
            onDone={(goal) => {
              setGoalComplete(null);
              // It leaves the list, so the board shows every task again.
              if (filter.goal === goal.id) changeFilter({ goal: "*" });
              notify(t("Goal “{0}” concluded.", [goal.name]));
              void refresh();
            }}
          />
        )}
        {goalReopen && (
          <GoalReopen
            goal={goalReopen}
            done={data.tasks.filter(
              (t) => t.goalId === goalReopen.id && t.status === "done",
            )}
            onClose={() => setGoalReopen(null)}
            onReopened={(goal, reviewed) => {
              setGoalReopen(null);
              notify(
                reviewed === 0
                  ? t("Goal “{0}” reopened.", [goal.name])
                  : reviewed === 1
                    ? t("Goal “{0}” reopened, its task back in review.", [
                        goal.name,
                      ])
                    : t("Goal “{0}” reopened, {1} tasks back in review.", [
                        goal.name,
                        reviewed,
                      ]),
              );
              void refresh();
            }}
          />
        )}
        {goalDelete && (
          <GoalDelete
            goal={goalDelete}
            taskCount={
              data.tasks.filter((t) => t.goalId === goalDelete.id).length
            }
            onClose={() => setGoalDelete(null)}
            onDeleted={(goal) => {
              setGoalDelete(null);
              notify(t("Goal “{0}” deleted.", [goal.name]));
              void refresh();
            }}
          />
        )}
        {projectDelete && (
          <ProjectDelete
            project={projectDelete}
            taskCount={
              data.tasks.filter((t) => t.projectId === projectDelete.id).length
            }
            onClose={() => setProjectDelete(null)}
            onDeleted={(deleted) => {
              setProjectDelete(null);
              if (selectedTask?.projectId === deleted.id) setSelected(null);
              forget(deleted.id);
              notify(t("Project “{0}” deleted.", [deleted.name]));
              void refresh();
            }}
          />
        )}
        {projectMove && (
          <ProjectMove
            project={projectMove}
            taskCount={
              data.tasks.filter((t) => t.projectId === projectMove.id).length
            }
            targets={otherWorkspaces(workspaces.list)}
            onClose={() => setProjectMove(null)}
            onMoved={(moved, target) => {
              setProjectMove(null);
              if (selectedTask?.projectId === moved.id) setSelected(null);
              forget(moved.id);
              notify(
                t("“{0}” moved to {1}.", [moved.name, workspaceName(target)]),
              );
              void refresh();
            }}
          />
        )}
        {workspaceLeave && workspaces.list && (
          <WorkspaceLeave
            {...workspaceLeave}
            fallback={leaveFallback}
            last={
              workspaceLeave.workspace.path === workspaces.list.active &&
              !leaveFallback
            }
            onClose={() => setWorkspaceLeave(null)}
            onDone={(list) => {
              // Leaving the open one switched workspaces, or left none, so the window reloads.
              if (workspaceLeave.workspace.path === workspaces.list?.active)
                return workspaces.enter(list);
              workspaces.setList(list);
              setWorkspaceLeave(null);
              const name = workspaceName(workspaceLeave.workspace);
              notify(
                workspaceLeave.mode === "remove"
                  ? t("“{0}” left the list. The file wasn't touched.", [name])
                  : t("Workspace “{0}” deleted.", [name]),
              );
            }}
          />
        )}
        {workspaces.naming && (
          <WorkspaceNaming
            onClose={() => workspaces.setNaming(null)}
            onSubmit={async (name) =>
              workspaces.enter(
                await openWorkspace(workspaces.naming ?? "", name),
              )
            }
          />
        )}
        {workspaceComposer}
        {labelsManager && project && (
          <ProjectLabelsManager
            key={`${project.id}:${labelsManager}`}
            kind={labelsManager}
            projectId={project.id}
            entries={data[labelsManager] ?? []}
            onClose={() => setLabelsManager(null)}
            onChanged={async (message, removed) => {
              if (removed) {
                setFilters((current) => {
                  const stored = current[project.id];
                  if (!stored) return current;
                  return {
                    ...current,
                    [project.id]: {
                      ...stored,
                      [labelsManager]: stored[labelsManager].filter(
                        (name) => !removed.includes(name),
                      ),
                    },
                  };
                });
              }
              await refresh();
              notify(message);
            }}
          />
        )}
        {shortcutsOpen && (
          <ShortcutsSheet onClose={() => setShortcutsOpen(false)} />
        )}
        {switcher && (
          <ProjectSwitcher
            projects={data.projects}
            openCounts={openCounts}
            currentId={project?.id}
            onClose={() => setSwitcher(false)}
            onOpen={(target) => {
              setSwitcher(false);
              navigate({ kind: "project", id: target.id });
            }}
          />
        )}
        {search && (
          <SearchPanel
            projects={data.projects}
            recent={recentSearchResults(data)}
            onClose={() => setSearch(false)}
            onOpen={(result, query) => {
              setSearch(false);
              if (!closeDetails()) return;
              const destination: Destination = {
                kind: "project",
                id: result.projectId,
              };
              switch (result.kind) {
                case "project":
                  rememberSearchItem(data.databasePath, "project", result.id);
                  setGitFocus(null);
                  visit({ destination, mode: "project" });
                  break;
                case "goal":
                  openGoalBoard(result.projectId, result.id);
                  break;
                case "document":
                  openNote(
                    result.projectId,
                    result.id,
                    result.excerpt ? query : undefined,
                  );
                  break;
                default: {
                  const task = data.tasks.find(
                    (item) => item.id === (result.taskId ?? result.id),
                  );
                  if (task)
                    openTask(task, result.taskId ? result.id : undefined);
                }
              }
            }}
          />
        )}
      </div>
    </AgentProfilesContext.Provider>
  );
  return (
    <CardFieldsContext.Provider value={cardFields}>
      <NoticeHostContext.Provider value={noticeHost}>
        {content}
      </NoticeHostContext.Provider>
    </CardFieldsContext.Provider>
  );
}
