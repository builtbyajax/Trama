import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  ViewTransition,
  type ComponentProps,
  type KeyboardEvent,
  type MutableRefObject,
} from "react";
import {
  useTaskAutosave,
  useTaskDetails,
  type SaveState,
} from "../hooks/useTaskAutosave";
import { addNote, deleteNote, errorMessage, openUrl } from "../lib/api";
import { ariaKeys, shortcutLabel, shortcuts } from "../lib/shortcuts";
import { slideTabs } from "../lib/tabSlide";
import {
  agentName,
  useAgentProfile,
  useAgentProfiles,
  workState,
  shortName,
} from "../lib/agents";
import {
  statusTitle,
  type AgentProfile,
  type GitFocus,
  type Goal,
  type Project,
  type Task,
  type TaskAssignee,
  type TaskStatus,
} from "../lib/types";
import { FormError } from "./FormError";
import { Activity } from "./Activity";
import { AgentTrail } from "./AgentTrail";
import { AutoTextarea } from "./AutoTextarea";
import { Glyph } from "./BoardFilters";
import { BranchMenu } from "./BranchMenu";
import { BriefingEditor, BriefingRead } from "./Briefing";
import { CategoryMenu } from "./CategoryMenu";
import { Field } from "./Field";
import { Icon } from "./Icon";
import { KeyHint } from "./KeyHint";
import { radioKeyDown } from "./Segmented";
import { Select, type SelectOption } from "./Select";
import { TaskDelete } from "./TaskDelete";
import { goalOptions, statusOptions } from "./TaskFields";
import { TaskDocuments } from "./notes/TaskDocuments";
import { t } from "../lib/i18n";

const typing = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.matches("input, textarea, [role='combobox'], [contenteditable]") ||
    Boolean(
      target.closest("[role='listbox'], [role='menu'], .briefing-editor"),
    ));

const taskTabs = [
  ["briefing", "Briefing"],
  ["history", "History"],
] as const;

export type SheetMode = "sheet" | "page";

/**
 * You, any agent, then the agent profiles still connected and the one the task has: a profile is
 * "agent:<id>".
 */
function assigneeOptions(
  profiles: Map<string, AgentProfile>,
  current: string | null | undefined,
): SelectOption<string>[] {
  return [
    { value: "user", label: t("You"), icon: <Glyph who="user" /> },
    { value: "agent", label: t("Any agent"), icon: <Glyph who="agent" /> },
    ...[...profiles.values()]
      .filter((p) => p.presence !== "offline" || p.id === current)
      .map((p) => ({
        value: `agent:${p.id}`,
        label: shortName(p.displayName),
        icon: <Glyph who="agent" profileId={p.id} />,
      })),
  ];
}
const saveText: Record<SaveState, string> = {
  idle: t("Saved automatically"),
  pending: t("Saving…"),
  saving: t("Saving…"),
  saved: t("Saved"),
  invalid: t("The title can't be empty"),
  error: t("Couldn't save"),
};

/**
 * A task opened over the board. As a sheet it drops over the dimmed board for reading and quick
 * changes: title, property chips, the briefing collapsed to a preview and the activity, which is
 * the only part that scrolls. ⌘↩ (or the briefing's pencil, or a click on its text) turns it into a full page with the
 * block editor beside the activity. Every edit saves on its own.
 */
export function TaskSheet({
  task,
  activityEntry,
  project,
  categories,
  areas,
  branches,
  goals,
  onOpenNote,
  mode,
  cardPreview,
  entryMotion,
  backLabel,
  position,
  closeGuard,
  onPrevious,
  onNext,
  onMode,
  onClose,
  onChanged,
  onDeleted,
  onGit,
}: {
  task: Task;
  activityEntry?: string;
  project?: Project;
  categories: string[];
  /** The project's areas, alphabetically. */
  areas: string[];
  /** The project's local branches; null while unknown. */
  branches: string[] | null;
  /** The project's goals. */
  goals: Goal[];
  onOpenNote: (path: string) => void;
  mode: SheetMode;
  cardPreview?: boolean;
  entryMotion?: "list" | "overview";
  /** Where the page's back button returns to. */
  backLabel: string;
  position?: { index: number; total: number };
  /** Set by the sheet: returns true when closing must wait (an edit that failed to save). */
  closeGuard: MutableRefObject<(() => boolean) | null>;
  onPrevious?: () => void;
  onNext?: () => void;
  onMode: (mode: SheetMode) => void;
  onClose: () => void;
  onChanged: () => void;
  onDeleted: (task: Task) => void;
  onGit: (focus: GitFocus) => void;
}) {
  const sheet = useRef<HTMLElement>(null);
  const page = mode === "page";
  const [hasExpanded, setHasExpanded] = useState(page);
  if (page && !hasExpanded) setHasExpanded(true);
  const skipEntry =
    cardPreview ||
    hasExpanded ||
    (entryMotion === "overview" &&
      typeof document.startViewTransition === "function");
  const save = useTaskAutosave(task, onChanged);
  const { value } = save;
  const activity = useTaskDetails(task);
  const [activityError, setActivityError] = useState("");
  const [editBriefing, setEditBriefing] = useState(false);
  const [tab, setTab] = useState<(typeof taskTabs)[number][0]>(
    activityEntry ? "history" : "briefing",
  );
  const showTab = (next: typeof tab) =>
    slideTabs(next === "history", () => setTab(next), "task");
  const tabIndicator = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const indicator = tabIndicator.current;
    const tabs = indicator?.parentElement;
    const label = tabs?.querySelector<HTMLElement>(
      '[aria-selected="true"] .button-label',
    );
    if (!indicator || !tabs || !label) return;

    const place = () => {
      const row = tabs.getBoundingClientRect();
      const text = label.getBoundingClientRect();
      indicator.style.width = `${text.width + 4}px`;
      indicator.style.transform = `translate(${text.left - row.left - 2}px, ${text.bottom - row.top + 3}px)`;
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(tabs);
    tabs
      .querySelectorAll(".button-label")
      .forEach((item) => observer.observe(item));
    return () => observer.disconnect();
  }, [tab, page]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const failed = save.state === "error" || save.state === "invalid";
  const profiles = useAgentProfiles();
  const work = workState({ ...task, ...value }, profiles);
  const holder = useAgentProfile(
    value.assignee === "agent" ? value.agentProfileId : null,
  );
  useEffect(() => {
    closeGuard.current = () => {
      if (failed && save.pending()) {
        sheet.current
          ?.querySelector<HTMLElement>(".sheet-foot button")
          ?.focus();
        return true;
      }
      void save.flush();
      return false;
    };
    return () => {
      closeGuard.current = null;
    };
  }, [failed, save, closeGuard]);
  useEffect(() => {
    // Keyboard focus moves into the sheet and returns to where it came from.
    const previous = document.activeElement as HTMLElement | null;
    sheet.current?.focus({ preventScroll: true });
    return () => {
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    if (!page) setEditBriefing(false);
  }, [page]);
  const keyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (
      event.defaultPrevented ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      typing(event.target)
    )
      return;
    const go =
      event.key === "ArrowUp"
        ? onPrevious
        : event.key === "ArrowDown"
          ? onNext
          : undefined;
    if (!go) return;
    event.preventDefault();
    go();
  };
  const editInPage = () => {
    setEditBriefing(true);
    onMode("page");
  };
  const repository = project?.repositoryPath;
  const states = Object.keys(statusTitle) as TaskStatus[];
  return (
    <>
      {!page && (
        <ViewTransition
          default="none"
          enter={{
            "task-open": "task-scrim",
            "task-overview-open": "task-scrim",
            "task-overview-handoff": "task-scrim",
            "task-collapse": "task-scrim",
            default: "none",
          }}
          exit={{
            "task-close": "task-scrim",
            "task-expand": "task-scrim",
            "task-dismiss": "task-scrim",
            "task-list-close": "task-scrim",
            "task-overview-close": "task-scrim",
            default: "none",
          }}
        >
          <button
            type="button"
            className="sheet-scrim"
            data-skip-entry={skipEntry || undefined}
            data-entry-motion={entryMotion}
            aria-label={t("Close task")}
            tabIndex={-1}
            onClick={onClose}
          />
        </ViewTransition>
      )}
      <TaskSheetFrame
        ref={sheet}
        className={`sheet ${page ? "page" : ""}`}
        data-skip-entry={skipEntry || undefined}
        data-entry-motion={entryMotion}
        aria-label={t("Task: {0}", [task.title])}
        tabIndex={-1}
        onKeyDown={keyDown}
      >
        <header className="sheet-head">
          <div className="sheet-leading">
            {page && (
              <button
                type="button"
                className="button ghost back"
                onClick={onClose}
              >
                <Icon name="chevronLeft" size={13} />
                <span className="button-label">{backLabel}</span>
              </button>
            )}
            {position && (
              <span className="sheet-position">
                {position.index + 1} {t("of")} {position.total}
              </span>
            )}
            <span className={`save-state ${save.state}`} role="status">
              <span className="save-dot" aria-hidden="true" />
              <span className="truncate">{saveText[save.state]}</span>
            </span>
          </div>
          <div
            className="sheet-tabs"
            role="tablist"
            aria-label={t("Task content")}
          >
            <span
              className="sheet-tab-indicator"
              ref={tabIndicator}
              aria-hidden="true"
            />
            {taskTabs.map(([key, label], index) => (
              <button
                key={key}
                type="button"
                role="tab"
                id={`task-tab-${key}`}
                aria-selected={tab === key}
                aria-controls={`task-panel-${key}`}
                tabIndex={tab === key ? 0 : -1}
                onClick={() => showTab(key)}
                onKeyDown={(event) => {
                  if (event.key === "ArrowUp" || event.key === "ArrowDown")
                    return;
                  const list = event.currentTarget.parentElement;
                  radioKeyDown(event, taskTabs.length, index, (next) => {
                    showTab(taskTabs[next][0]);
                    list?.querySelectorAll("button")[next]?.focus();
                  });
                }}
              >
                <span className="button-label">{t(label)}</span>
              </button>
            ))}
          </div>
          <span className="sheet-actions">
            <button
              type="button"
              className="icon-button"
              aria-label={t("Previous task")}
              data-tooltip={t("Previous task  ↑")}
              disabled={!onPrevious}
              onClick={onPrevious}
            >
              <Icon name="chevronUp" size={15} />
            </button>
            <button
              type="button"
              className="icon-button"
              aria-label={t("Next task")}
              data-tooltip={t("Next task  ↓")}
              disabled={!onNext}
              onClick={onNext}
            >
              <Icon name="chevronDown" size={15} />
            </button>
            <span className="head-divider" aria-hidden="true" />
            <button
              type="button"
              className="icon-button"
              aria-label={page ? t("Back to sheet") : t("Open as full page")}
              aria-keyshortcuts={ariaKeys(shortcuts.fullPage)}
              data-tooltip={`${page ? t("Back to sheet") : t("Open as full page")}  ${shortcutLabel(shortcuts.fullPage)}`}
              onClick={() => onMode(page ? "sheet" : "page")}
            >
              <Icon name={page ? "collapse" : "expand"} size={15} />
              <KeyHint keys={shortcuts.fullPage} />
            </button>
            <button
              type="button"
              className="icon-button danger-hover"
              aria-label={t("Delete task…")}
              data-tooltip={t("Delete task…")}
              onClick={() => setConfirmDelete(true)}
            >
              <Icon name="trash" size={15} />
            </button>
            <button
              type="button"
              className="icon-button"
              aria-label={t("Close task")}
              data-tooltip={t("Close  {0}", [shortcutLabel(["escape"])])}
              data-tooltip-align="end"
              onClick={onClose}
            >
              <Icon name="close" size={14} />
            </button>
          </span>
        </header>
        <div className="sheet-body scroll">
          <div className="sheet-identity">
            <div className="sheet-main-inner">
              <Field
                label={t("Heading")}
                hideLabel
                className="sheet-title-field"
              >
                {({ id }) => (
                  <AutoTextarea
                    id={id}
                    className="sheet-title"
                    required
                    maxRows={4}
                    submitOnEnter
                    value={value.title}
                    onChange={(e) =>
                      save.change({ title: e.target.value.replace(/\n/g, " ") })
                    }
                    onBlur={() => void save.flush()}
                    placeholder={t("Task title")}
                  />
                )}
              </Field>
              <div
                className="prop-chips"
                role="group"
                aria-label={t("Properties")}
              >
                <Select
                  label={t("Status")}
                  size="sm"
                  className="prop-chip"
                  value={value.status}
                  options={statusOptions(states)}
                  onChange={(status) => save.change({ status }, 0)}
                />
                <Select
                  label={t("Assignee")}
                  size="sm"
                  className="prop-chip"
                  value={
                    holder ? `agent:${holder.id}` : (value.assignee ?? "agent")
                  }
                  options={assigneeOptions(profiles, value.agentProfileId)}
                  onChange={(choice) => {
                    const [assignee, profile] = choice.split(":");
                    save.change(
                      {
                        assignee: assignee as TaskAssignee,
                        agentProfileId: profile ?? null,
                      },
                      0,
                    );
                  }}
                />
                <CategoryMenu
                  value={value.category}
                  categories={categories}
                  onChange={(category) =>
                    category && save.change({ category }, 0)
                  }
                />
                <CategoryMenu
                  kind="area"
                  value={value.area ?? null}
                  categories={areas}
                  onChange={(area) => save.change({ area }, 0)}
                />
                {(goals.length > 0 || value.goalId) && (
                  <Select
                    label={t("Goal")}
                    size="sm"
                    className={`prop-chip goal-chip ${value.goalId ? "" : "empty"}`}
                    value={value.goalId ?? ""}
                    options={goalOptions(goals, value.goalId).map((o) => ({
                      ...o,
                      icon: (
                        <Icon
                          name={o.value ? "target" : "goalEmpty"}
                          size={12}
                        />
                      ),
                    }))}
                    onChange={(goalId) =>
                      save.change({ goalId: goalId || null }, 0)
                    }
                  />
                )}
                {repository ? (
                  <BranchMenu
                    projectId={task.projectId}
                    value={value.repositoryBranch}
                    branches={branches}
                    done={value.status === "done"}
                    onChange={(repositoryBranch) =>
                      save.change({ repositoryBranch }, 0)
                    }
                  />
                ) : (
                  task.repositoryBranch && (
                    <span
                      className="prop-chip ref"
                      data-tooltip={task.repositoryBranch}
                    >
                      <Icon name="branch" size={12} />
                      <code className="truncate">{task.repositoryBranch}</code>
                    </span>
                  )
                )}
                {task.commitHash && (
                  <button
                    type="button"
                    className="prop-chip ref"
                    disabled={!repository}
                    aria-label={t("Commit {0}, open in Git history", [
                      task.commitHash.slice(0, 12),
                    ])}
                    data-tooltip={
                      repository ? t("Open in Git history") : undefined
                    }
                    onClick={() =>
                      onGit({ kind: "commit", id: task.commitHash! })
                    }
                  >
                    <Icon name="commit" size={12} />
                    <code className="button-label">
                      {task.commitHash.slice(0, 7)}
                    </code>
                  </button>
                )}
                {task.pullRequestNumber && (
                  <button
                    type="button"
                    className="prop-chip ref link"
                    disabled={!repository && !task.pullRequestUrl}
                    onClick={() =>
                      repository
                        ? onGit({ kind: "pr", number: task.pullRequestNumber! })
                        : task.pullRequestUrl &&
                          void openUrl(task.pullRequestUrl).catch((e) =>
                            setActivityError(errorMessage(e)),
                          )
                    }
                  >
                    <Icon
                      name={repository ? "pullRequest" : "external"}
                      size={12}
                    />
                    <span className="button-label">
                      {t("PR #")}
                      {task.pullRequestNumber}
                    </span>
                  </button>
                )}
              </div>
              {work && (
                <p className={`agent-working ${work}`}>
                  {work === "live" && <AgentTrail animate={Boolean(holder)} />}
                  <Glyph who="agent" profileId={holder?.id} />
                  {work === "stopped"
                    ? t("{0} stopped on this task", [agentName(holder)])
                    : holder
                      ? t("{0} is on this task", [agentName(holder)])
                      : t("The agent is on this task")}
                </p>
              )}
            </div>
          </div>
          <ViewTransition
            default="none"
            update={{
              "task-tab-slide-forward": "tab-slide-forward",
              "task-tab-slide-back": "tab-slide-back",
              default: "none",
            }}
          >
            <div className="sheet-panels">
              <div
                id="task-panel-briefing"
                className="sheet-main"
                role="tabpanel"
                aria-labelledby="task-tab-briefing"
                hidden={tab !== "briefing"}
              >
                <div className="sheet-main-inner">
                  <TaskDocuments
                    task={task}
                    project={project}
                    documents={activity.details?.documents ?? []}
                    onChanged={() => {
                      void activity.reload();
                      onChanged();
                    }}
                    onOpenNote={onOpenNote}
                  />
                  {page ? (
                    <section
                      className="briefing"
                      aria-labelledby="briefing-title"
                    >
                      <header className="briefing-head">
                        <h2 id="briefing-title" className="caps">
                          {t("Briefing")}
                        </h2>
                        <span className="briefing-note">
                          {t("what the agent receives · Markdown")}
                        </span>
                        <span className="briefing-rule" aria-hidden="true" />
                      </header>
                      <BriefingEditor
                        value={value.details}
                        autoFocus={editBriefing}
                        onChange={(details) => save.change({ details })}
                      />
                      <p className="briefing-shortcuts">
                        {t("Shortcuts:")}{" "}
                        <code className="inline-code">- </code> {t("list ·")}{" "}
                        <code className="inline-code">[] </code> {t("task ·")}{" "}
                        <code className="inline-code">## </code>{" "}
                        {t("heading ·")}{" "}
                        <code className="inline-code">&gt; </code>{" "}
                        {t("quote ·")}{" "}
                        <code className="inline-code">{t("**bold**")}</code> ·{" "}
                        <code className="inline-code">{t("`code`")}</code>
                      </p>
                    </section>
                  ) : (
                    /* The card opens the editor; a separate button gives it a keyboard target. */
                    <section
                      className="briefing card"
                      aria-labelledby="briefing-title"
                      onClick={(event) => {
                        if (
                          !(event.target as HTMLElement).closest(
                            "a, button, input, [role='checkbox']",
                          )
                        )
                          editInPage();
                      }}
                    >
                      <button
                        type="button"
                        className="sr-only briefing-hit"
                        aria-keyshortcuts={ariaKeys(shortcuts.fullPage)}
                        onClick={editInPage}
                      >
                        {t("Edit briefing full screen")}
                      </button>
                      <header className="briefing-head">
                        <h2 id="briefing-title" className="caps">
                          {t("Briefing")}
                        </h2>
                        <span className="briefing-note">
                          {t("what the agent receives")}
                        </span>
                        <span className="briefing-actions">
                          <span className="briefing-pencil" aria-hidden="true">
                            <Icon name="pencil" size={13} />
                          </span>
                        </span>
                      </header>
                      <div className="briefing-body">
                        {value.details.trim() ? (
                          <BriefingRead value={value.details} />
                        ) : (
                          <p className="briefing-empty">
                            {t(
                              "No briefing yet. Click to tell the agent what to do.",
                            )}
                          </p>
                        )}
                      </div>
                    </section>
                  )}
                  <FormError message={activityError} />
                </div>
              </div>
              <div
                id="task-panel-history"
                className="sheet-history"
                role="tabpanel"
                aria-labelledby="task-tab-history"
                hidden={tab !== "history"}
              >
                <Activity
                  targetEntry={activityEntry}
                  details={activity.details}
                  error={activity.error || activityError}
                  onAddNote={async (body) => {
                    try {
                      await addNote(task, body);
                      setActivityError("");
                      await activity.reload();
                      return true;
                    } catch (e) {
                      setActivityError(errorMessage(e));
                      return false;
                    }
                  }}
                  onDeleteNote={(id) =>
                    void deleteNote(task, id)
                      .then(() => {
                        setActivityError("");
                        return activity.reload();
                      })
                      .catch((e) => setActivityError(errorMessage(e)))
                  }
                />
              </div>
            </div>
          </ViewTransition>
        </div>
        {failed && (
          <footer className="sheet-foot">
            <FormError
              message={
                save.state === "invalid"
                  ? t("Give the task a title to save your changes.")
                  : t("Couldn't save: {0}", [save.error])
              }
            />
            {save.state === "error" && (
              <button
                type="button"
                className="button"
                onClick={() => void save.flush()}
              >
                <span className="button-label">{t("Try again")}</span>
              </button>
            )}
            <button type="button" className="button" onClick={save.discard}>
              <span className="button-label">{t("Discard changes")}</span>
            </button>
          </footer>
        )}
      </TaskSheetFrame>
      {confirmDelete && (
        <TaskDelete
          task={task}
          projectName={project?.name}
          onBefore={save.discard}
          onClose={() => setConfirmDelete(false)}
          onDeleted={() => {
            onChanged();
            onDeleted(task);
          }}
        />
      )}
    </>
  );
}

function TaskSheetFrame(props: ComponentProps<"section">) {
  return (
    <ViewTransition
      name="task-preview"
      default="none"
      enter={{
        "task-open": "preview-zoom",
        "task-overview-open": "task-overview-enter",
        "task-overview-handoff": "task-overview-enter",
        default: "none",
      }}
      exit={{
        "task-close": "preview-zoom",
        "task-dismiss": "task-preview",
        "task-list-close": "task-list-exit",
        "task-overview-close": "task-overview-exit",
        default: "none",
      }}
      update={{
        "task-expand": "task-preview",
        "task-collapse": "task-preview",
        default: "none",
      }}
    >
      <section {...props} />
    </ViewTransition>
  );
}
