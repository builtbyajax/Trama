import { useMemo, useState } from "react";
import { t } from "../lib/i18n";
import {
  boardStatuses,
  goalProgress,
  statusTitle,
  taskCountLabel as taskCount,
  type BoardView,
  type FlowStage,
  type Goal,
  type Task,
  type TaskStatus,
} from "../lib/types";
import { daysUntil, relativeDay } from "./DatePicker";
import { concludedDay, goalDay, goalStage } from "./Goals";
import { GoalBoardTransition } from "./GoalBoardTransition";
import { GoalThumbnail } from "./GoalThumbnail";
import { Icon, StatusIcon } from "./Icon";
import { ProjectPulse } from "./ProjectPulse";
import { ContextMenu, type MenuItem } from "./Sidebar";

/** Past this many days away, a target shows its date instead of the days left. */
const NEAR = 30;
const recentGoalLimit = 5;
const projectStatuses: TaskStatus[] = [...boardStatuses, "done"];

/**
 * The project's first tab: the latest work, totals by status, then
 * its goals: those under way with their board, those still to start and the concluded ones.
 */
export function ProjectPage({
  tasks,
  goals,
  stages,
  boardView,
  names,
  onOpenTask,
  onSendTask,
  onOpenGoal,
  onOpenStatus,
  onNewGoal,
  onEditGoal,
  onCompleteGoal,
  onReopenGoal,
  onDeleteGoal,
  onArchive,
}: {
  /** The project's tasks, done ones included. */
  tasks: Task[];
  /** The project's goals, in the order the page lists them. */
  goals: Goal[];
  stages: FlowStage[];
  /** The view the Board tab is on, which the thumbnails follow. */
  boardView: BoardView;
  /** Every area of the project, so a color stays with its area. */
  names: string[];
  onOpenTask: (task: Task) => void;
  onSendTask: (task: Task) => Promise<void>;
  /** Opens the board on a goal, "" for tasks without one, or "*" for every task. */
  onOpenGoal: (goalId: string) => void;
  onOpenStatus: (status: TaskStatus) => void;
  onNewGoal: () => void;
  onEditGoal: (goal: Goal) => void;
  onCompleteGoal: (goal: Goal) => void;
  onReopenGoal: (goal: Goal) => void;
  onDeleteGoal: (goal: Goal) => void;
  /** The project's Archive. */
  onArchive: () => void;
}) {
  const [menu, setMenu] = useState<{
    goal: Goal;
    x: number;
    y: number;
    trigger: HTMLElement;
  } | null>(null);
  const counts = { backlog: 0, todo: 0, inProgress: 0, review: 0, done: 0 };
  for (const task of tasks) counts[task.status]++;
  const showBacklog =
    counts.backlog > 0 || stages.some((stage) => stage.status === "backlog");
  const statuses = showBacklog
    ? projectStatuses
    : projectStatuses.filter((status) => status !== "backlog");
  const byGoal = useMemo(() => {
    const result = new Map<string | null, Task[]>();
    for (const task of tasks)
      result.set(task.goalId, [...(result.get(task.goalId) ?? []), task]);
    return result;
  }, [tasks]);
  const sections = {
    started: goals.filter((goal) => goalStage(goal, tasks) === "started"),
    waiting: goals.filter((goal) => goalStage(goal, tasks) === "waiting"),
    concluded: goals.filter((goal) => goalStage(goal, tasks) === "concluded"),
  };
  const loose = byGoal.get(null) ?? [];
  const loosePreview = [...loose].sort(
    (a, b) =>
      Number(a.status === "done") - Number(b.status === "done") ||
      b.updatedAt - a.updatedAt,
  )[0];
  const menuItems = (goal: Goal): MenuItem[] => {
    const progress = goalProgress(goal, tasks);
    const items: MenuItem[] = [
      {
        label: t("Edit goal…"),
        icon: "pencil",
        onSelect: () => onEditGoal(goal),
      },
    ];
    if (goal.completedAt !== null)
      items.push({
        label: t("Reopen goal"),
        icon: "arrowUp",
        onSelect: () => onReopenGoal(goal),
      });
    else if (progress.total > 0 && progress.done === progress.total)
      items.push({
        label: t("Conclude goal…"),
        icon: "check",
        onSelect: () => onCompleteGoal(goal),
      });
    items.push({
      label: t("Delete goal…"),
      icon: "trash",
      danger: true,
      separated: true,
      onSelect: () => onDeleteGoal(goal),
    });
    return items;
  };
  const thumbnail = (goal: Goal) => (
    <GoalThumbnail
      key={goal.id}
      goal={goal}
      tasks={byGoal.get(goal.id) ?? []}
      stages={stages}
      view={boardView}
      names={names}
      onEnter={onOpenGoal}
      onMenu={(x, y, trigger, target) =>
        setMenu({ goal: target, x, y, trigger })
      }
    />
  );
  const goalRow = (goal: Goal) => (
    <GoalRow
      key={goal.id}
      goal={goal}
      count={byGoal.get(goal.id)?.length ?? 0}
      onOpen={() => onOpenGoal(goal.id)}
      onMenu={(x, y, trigger) => setMenu({ goal, x, y, trigger })}
    />
  );
  return (
    <div className="page scroll project-page">
      <div className="page-inner wide">
        <ProjectPulse
          tasks={tasks}
          goals={goals}
          onOpenTask={onOpenTask}
          onSendTask={onSendTask}
        />

        <section className="project-task-views" aria-label={t("Tasks")}>
          <GoalBoardTransition goalId="*">
            <button
              type="button"
              className="project-task-view project-task-map"
              data-goal-board-anchor="*"
              aria-labelledby="project-task-map-title"
              aria-describedby="project-task-map-count"
              onClick={() => onOpenGoal("*")}
            >
              <span className="project-task-view-top">
                <Icon name="navBoard" size={17} />
                <span id="project-task-map-count">
                  {taskCount(tasks.length)}
                </span>
              </span>
              <span className="project-task-map-lanes" aria-hidden="true">
                {statuses.map((status) => (
                  <span
                    key={status}
                    className="project-task-map-lane"
                    data-status={status}
                  >
                    {Array.from(
                      { length: Math.min(counts[status], 3) },
                      (_, index) => (
                        <span key={index} />
                      ),
                    )}
                  </span>
                ))}
              </span>
              <span className="project-task-view-bottom">
                <strong id="project-task-map-title">{t("Every task")}</strong>
                <Icon name="arrowUpRight" />
              </span>
            </button>
          </GoalBoardTransition>
          <GoalBoardTransition goalId="">
            <button
              type="button"
              className="project-task-view project-task-triage"
              data-goal-board-anchor=""
              aria-labelledby="project-task-triage-title"
              aria-describedby="project-task-triage-count project-task-triage-preview"
              onClick={() => onOpenGoal("")}
            >
              <span className="project-task-view-top">
                <Icon name="inbox" size={17} />
                <span id="project-task-triage-count">
                  {taskCount(loose.length)}
                </span>
              </span>
              <span
                id="project-task-triage-preview"
                className="project-task-triage-preview"
                data-empty={loosePreview ? undefined : ""}
              >
                {loosePreview && <Icon name="task" size={14} />}
                <span className="truncate">
                  {loosePreview?.title ?? t("No tasks without a goal")}
                </span>
              </span>
              <span className="project-task-view-bottom">
                <strong id="project-task-triage-title">
                  {t("Tasks without a goal")}
                </strong>
                <Icon name="arrowUpRight" />
              </span>
            </button>
          </GoalBoardTransition>
        </section>

        <section aria-labelledby="project-statuses">
          <h2 id="project-statuses" className="project-section-title">
            {t("Tasks by status")}
          </h2>
          <ul className="project-statuses">
            {statuses.map((status) => (
              <li key={status}>
                <button
                  type="button"
                  className="project-status"
                  data-status={status}
                  onClick={() => onOpenStatus(status)}
                >
                  <span className="project-status-label">
                    <StatusIcon status={status} />
                    <span className="button-label">{statusTitle[status]}</span>
                  </span>
                  <span className="project-status-count">{counts[status]}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section className="project-goals" aria-labelledby="project-goals">
          <h2 id="project-goals" className="project-section-title">
            {t("Goals")}
          </h2>
          {goals.length === 0 && (
            <div className="project-goals-empty">
              <div>
                <h3>{t("Your first goal")}</h3>
                <p>{t("See the goal's tasks on their own board.")}</p>
                <button
                  type="button"
                  className="button primary"
                  onClick={onNewGoal}
                >
                  <Icon name="plus" />
                  <span className="button-label">{t("Create goal")}</span>
                </button>
              </div>
              <div className="project-goals-empty-preview" aria-hidden="true">
                <span className="project-goals-empty-preview-title">
                  <Icon name="target" />
                  <span />
                </span>
                <span className="project-goals-empty-preview-progress" />
                <div className="project-goals-empty-preview-lanes">
                  <span>
                    <i />
                    <i />
                  </span>
                  <span>
                    <i />
                  </span>
                  <span>
                    <i />
                  </span>
                </div>
              </div>
            </div>
          )}
          {sections.started.length > 0 && (
            <section
              className="project-goal-group"
              aria-labelledby="project-started"
            >
              <h3 id="project-started" className="project-goal-group-title">
                {t("In progress")}
              </h3>
              <div className="goal-thumbnail-grid">
                {sections.started.map(thumbnail)}
              </div>
            </section>
          )}

          {sections.waiting.length > 0 && (
            <section
              className="project-goal-group"
              aria-labelledby="project-waiting"
            >
              <h3 id="project-waiting" className="project-goal-group-title">
                {t("Not started")}
              </h3>
              <ul className="goal-rows">{sections.waiting.map(goalRow)}</ul>
            </section>
          )}

          {sections.concluded.length > 0 && (
            <section
              className="project-goal-group"
              aria-labelledby="project-concluded"
            >
              <h3 id="project-concluded" className="project-goal-group-title">
                {t("Recently delivered")}
              </h3>
              <ul className="goal-rows">
                {sections.concluded.slice(0, recentGoalLimit).map(goalRow)}
              </ul>
              {sections.concluded.length > recentGoalLimit && (
                <button
                  type="button"
                  className="button ghost small"
                  onClick={onArchive}
                >
                  <span className="button-label">
                    {t("See all in the Archive")}
                  </span>
                </button>
              )}
            </section>
          )}
        </section>
      </div>
      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          anchor={{ current: menu.trigger }}
          label={t("Actions for {0}", [menu.goal.name])}
          items={menuItems(menu.goal)}
          onClose={(restoreFocus) => {
            if (restoreFocus) menu.trigger.focus();
            setMenu(null);
          }}
        />
      )}
    </div>
  );
}

/** A goal in a line: version, name, how many tasks and when it is due or was concluded. */
function GoalRow({
  goal,
  count,
  onOpen,
  onMenu,
}: {
  goal: Goal;
  count: number;
  onOpen: () => void;
  onMenu: (x: number, y: number, trigger: HTMLElement) => void;
}) {
  const away = goal.targetDate ? daysUntil(goal.targetDate) : null;
  return (
    <li>
      <button
        type="button"
        className="goal-row"
        aria-haspopup="menu"
        onClick={onOpen}
        onContextMenu={(event) => {
          event.preventDefault();
          onMenu(event.clientX, event.clientY, event.currentTarget);
        }}
        onKeyDown={(event) => {
          if (!(event.shiftKey && event.key === "F10")) return;
          event.preventDefault();
          const rect = event.currentTarget.getBoundingClientRect();
          onMenu(rect.left, rect.bottom + 4, event.currentTarget);
        }}
      >
        <svg
          className="icon"
          width={13}
          height={13}
          viewBox="0 0 13 13"
          aria-hidden="true"
        >
          {goal.completedAt !== null ? (
            <path d="M3 7l2.5 2.5L10 4" />
          ) : (
            <>
              <circle cx={6.5} cy={6.5} r={4.5} />
              <circle cx={6.5} cy={6.5} r={2.25} />
              <circle
                cx={6.5}
                cy={6.5}
                r={0.65}
                fill="currentColor"
                stroke="none"
              />
            </>
          )}
        </svg>
        {goal.version && <span className="version-tag">{goal.version}</span>}
        <span className="truncate">{goal.name}</span>
        <span className="goal-row-meta">
          {count === 0 ? t("No tasks yet") : taskCount(count)}
        </span>
        <span
          className={`goal-row-meta ${away !== null && away < 0 && goal.completedAt === null ? "late" : ""}`}
        >
          {goal.completedAt !== null ? (
            <time dateTime={new Date(goal.completedAt * 1000).toISOString()}>
              {concludedDay(goal.completedAt)}
            </time>
          ) : goal.targetDate && away !== null ? (
            Math.abs(away) <= NEAR ? (
              relativeDay(goal.targetDate)
            ) : (
              goalDay(goal.targetDate)
            )
          ) : (
            ""
          )}
        </span>
      </button>
    </li>
  );
}
