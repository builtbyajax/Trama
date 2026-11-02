import { useMemo, useState } from "react";
import { stageName, taskStage } from "../lib/flow";
import { t } from "../lib/i18n";
import { stageOwner } from "../lib/lanes";
import {
  goalProgress,
  type BoardView,
  type FlowStage,
  type Goal,
  type Task,
} from "../lib/types";
import { Glyph } from "./BoardFilters";
import { daysUntil, relativeDay } from "./DatePicker";
import { concludedDay, goalDay, goalStage } from "./Goals";
import { GoalThumbnail } from "./GoalThumbnail";
import { Icon } from "./Icon";
import { ProjectPulse } from "./ProjectPulse";
import { ContextMenu, type MenuItem } from "./Sidebar";

/** Past this many days away, a target shows its date instead of the days left. */
const NEAR = 30;

/**
 * The project's first tab: the numbers of the moment, the flow with who holds each stage, then
 * its goals: those under way with their board, those still to start and the concluded ones.
 */
export function ProjectPage({
  tasks,
  goals,
  stages,
  boardView,
  names,
  onOpenTask,
  onOpenGoal,
  onOpenStage,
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
  /** Opens the board on a goal; "" is the tasks without one. */
  onOpenGoal: (goalId: string) => void;
  /** Opens the board filtered by a stage. */
  onOpenStage: (stageId: string) => void;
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
  const [concludedOpen, setConcludedOpen] = useState(false);
  const open = useMemo(
    () => tasks.filter((task) => task.status !== "done"),
    [tasks],
  );
  const byGoal = useMemo(() => {
    const result = new Map<string | null, Task[]>();
    for (const task of tasks)
      result.set(task.goalId, [...(result.get(task.goalId) ?? []), task]);
    return result;
  }, [tasks]);
  const stageTasks = (stage: FlowStage) =>
    open.filter((task) => taskStage(task, stages)?.id === stage.id);
  const sections = {
    started: goals.filter((goal) => goalStage(goal, tasks) === "started"),
    waiting: goals.filter((goal) => goalStage(goal, tasks) === "waiting"),
    concluded: goals.filter((goal) => goalStage(goal, tasks) === "concluded"),
  };
  const loose = byGoal.get(null) ?? [];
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
  const thumbnail = (goal?: Goal) => (
    <GoalThumbnail
      key={goal?.id ?? "loose"}
      goal={goal}
      tasks={byGoal.get(goal?.id ?? null) ?? []}
      stages={stages}
      view={boardView}
      names={names}
      onEnter={onOpenGoal}
      onMenu={(x, y, trigger, target) =>
        setMenu({ goal: target, x, y, trigger })
      }
    />
  );
  return (
    <div className="page scroll project-page">
      <div className="page-inner wide">
        <ProjectPulse tasks={open} onOpenTask={onOpenTask} />

        <section aria-labelledby="project-flow" className="project-flow">
          <h2 id="project-flow" className="project-section-title">
            {t("Flow")}
          </h2>
          <ol className="flow-strip">
            {stages
              .filter((stage) => stage.status !== "done")
              .map((stage) => {
                const own = stageTasks(stage);
                const owner = stageOwner(own);
                return (
                  <li key={stage.id}>
                    <button
                      type="button"
                      className="flow-strip-stage"
                      data-tooltip={t("Show on the board")}
                      onClick={() => onOpenStage(stage.id)}
                    >
                      <span className="truncate">{stageName(stage)}</span>
                      <span className="flow-strip-meta">
                        {owner && (
                          <Glyph
                            who={owner.assignee}
                            profileId={owner.profileId}
                          />
                        )}
                        <span className="count">{own.length}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
          </ol>
        </section>

        <section aria-labelledby="project-goals">
          <div className="project-section-head">
            <h2 id="project-goals" className="project-section-title">
              {t("In progress")}
            </h2>
          </div>
          {sections.started.length === 0 && loose.length === 0 ? (
            <p className="block-empty">
              {goals.length === 0
                ? t("No goals yet. Create one to follow a group of tasks.")
                : t("No goal has started yet.")}
            </p>
          ) : (
            <div className="goal-thumbnail-grid">
              {sections.started.map(thumbnail)}
              {loose.some((task) => task.status !== "done") && thumbnail()}
            </div>
          )}
        </section>

        {sections.waiting.length > 0 && (
          <section aria-labelledby="project-next">
            <h2 id="project-next" className="project-section-title">
              {t("Next")}
            </h2>
            <ul className="goal-rows">
              {sections.waiting.map((goal) => (
                <GoalRow
                  key={goal.id}
                  goal={goal}
                  count={byGoal.get(goal.id)?.length ?? 0}
                  onOpen={() => onOpenGoal(goal.id)}
                  onMenu={(x, y, trigger) => setMenu({ goal, x, y, trigger })}
                />
              ))}
            </ul>
          </section>
        )}

        {sections.concluded.length > 0 && (
          <section aria-labelledby="project-concluded">
            <button
              type="button"
              className="goal-section-toggle"
              aria-expanded={concludedOpen}
              onClick={() => setConcludedOpen(!concludedOpen)}
            >
              <Icon
                name={concludedOpen ? "chevronDown" : "chevronRight"}
                size={12}
              />
              <span id="project-concluded">{t("Concluded")}</span>
              <span className="count">{sections.concluded.length}</span>
            </button>
            {concludedOpen && (
              <ul className="goal-rows">
                {sections.concluded.slice(0, 10).map((goal) => (
                  <GoalRow
                    key={goal.id}
                    goal={goal}
                    count={byGoal.get(goal.id)?.length ?? 0}
                    onOpen={() => onOpenGoal(goal.id)}
                    onMenu={(x, y, trigger) => setMenu({ goal, x, y, trigger })}
                  />
                ))}
                {sections.concluded.length > 10 && (
                  <li>
                    <button
                      type="button"
                      className="button ghost small"
                      onClick={onArchive}
                    >
                      {t("See all in the Archive")}
                    </button>
                  </li>
                )}
              </ul>
            )}
          </section>
        )}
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
        <Icon name={goal.completedAt !== null ? "check" : "target"} size={13} />
        {goal.version && <span className="version-tag">{goal.version}</span>}
        <span className="truncate">{goal.name}</span>
        <span className="goal-row-meta">
          {count === 0
            ? t("No tasks yet")
            : count === 1
              ? t("1 task")
              : t("{0} tasks", [count])}
        </span>
        <span
          className={`goal-row-meta ${away !== null && away < 0 && goal.completedAt === null ? "late" : ""}`}
        >
          {goal.completedAt !== null
            ? t("Concluded on {0}", [concludedDay(goal.completedAt)])
            : goal.targetDate && away !== null
              ? Math.abs(away) <= NEAR
                ? relativeDay(goal.targetDate)
                : goalDay(goal.targetDate)
              : ""}
        </span>
      </button>
    </li>
  );
}
