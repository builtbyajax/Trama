import { memo, useLayoutEffect, useRef, useState } from "react";
import { t } from "../lib/i18n";
import type { BoardView, FlowStage, Goal, Task } from "../lib/types";
import { Board } from "./Board";
import { BoardList } from "./BoardList";
import { GoalProgressBar, goalDay, overdue } from "./Goals";

/** The size the board is drawn at before it is scaled into the thumbnail. */
const PREVIEW = { width: 1200, height: 700 };
const none = () => {};
const emptyGoals: Goal[] = [];

/**
 * A goal's board, as the real one drawn at full size and scaled down as a whole, so type and
 * spacing keep their proportions. It follows the view the project's Board tab is on. The whole
 * thing opens the goal.
 */
export const GoalThumbnail = memo(function GoalThumbnail({
  goal,
  tasks,
  stages,
  view,
  names,
  onEnter,
  onMenu,
}: {
  goal?: Goal;
  tasks: Task[];
  stages: FlowStage[];
  view: BoardView;
  names: string[];
  onEnter: (id: string) => void;
  /** The goal's actions, at a point, given back to the thumbnail when they close. */
  onMenu?: (x: number, y: number, trigger: HTMLElement, goal: Goal) => void;
}) {
  const frame = useRef<HTMLSpanElement>(null);
  const [width, setWidth] = useState(360);
  useLayoutEffect(() => {
    const element = frame.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setWidth(element.clientWidth));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const open = tasks.filter((task) => task.status !== "done");
  const done = tasks.length - open.length;
  return (
    // Not a <button>: the board drawn inside has buttons of its own.
    <div
      role="button"
      tabIndex={0}
      data-goal-thumbnail={goal?.id ?? ""}
      className="goal-thumbnail"
      onClick={() => onEnter(goal?.id ?? "")}
      onContextMenu={(event) => {
        if (!goal) return;
        event.preventDefault();
        onMenu?.(event.clientX, event.clientY, event.currentTarget, goal);
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onEnter(goal?.id ?? "");
        }
        if (event.shiftKey && event.key === "F10" && goal) {
          event.preventDefault();
          const rect = event.currentTarget.getBoundingClientRect();
          onMenu?.(rect.left, rect.bottom, event.currentTarget, goal);
        }
        if (
          ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(
            event.key,
          )
        ) {
          const buttons = [
            ...event.currentTarget
              .closest(".project-page")!
              .querySelectorAll<HTMLElement>("[data-goal-thumbnail]"),
          ];
          const index = buttons.indexOf(event.currentTarget);
          const direction =
            event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 1;
          buttons[
            Math.max(0, Math.min(buttons.length - 1, index + direction))
          ]?.focus();
          event.preventDefault();
        }
      }}
    >
      <span className="goal-thumbnail-heading">
        {goal?.version && <span className="version-tag">{goal.version}</span>}
        <strong className="truncate">
          {goal?.name ?? t("Tasks without a goal")}
        </strong>
        <span className="count">{t("{0} of {1}", [done, tasks.length])}</span>
      </span>
      {goal && (
        <span className="goal-thumbnail-progress">
          <GoalProgressBar bar goal={goal} tasks={tasks} />
          {goal.targetDate ? (
            <span
              className={`goal-thumbnail-date ${overdue(goal) ? "late" : ""}`}
            >
              {t("Due {0}", [goalDay(goal.targetDate)])}
            </span>
          ) : (
            <span
              className="goal-thumbnail-date placeholder"
              aria-hidden="true"
            />
          )}
        </span>
      )}
      <span
        className="goal-thumbnail-frame"
        ref={frame}
        style={{ aspectRatio: `${PREVIEW.width} / ${PREVIEW.height}` }}
      >
        <span
          className="goal-preview-content"
          inert
          style={{
            width: PREVIEW.width,
            height: PREVIEW.height,
            transform: `scale(${width / PREVIEW.width})`,
          }}
        >
          {view === "list" ? (
            <BoardList
              projectId=""
              stages={stages}
              activeGoal={goal}
              allAreaNames={names}
              tasks={open}
              goals={emptyGoals}
              onOpen={none}
            />
          ) : (
            <Board
              allAreaNames={names}
              tasks={open}
              stages={stages}
              concluded={tasks.filter((task) => task.status === "done")}
              onMove={none}
              onOpen={none}
            />
          )}
        </span>
      </span>
    </div>
  );
});
