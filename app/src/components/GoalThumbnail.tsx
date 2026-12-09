import { memo, useLayoutEffect, useRef } from "react";
import { t } from "../lib/i18n";
import type { BoardView, FlowStage, Goal, Task } from "../lib/types";
import { Board } from "./Board";
import { BoardList } from "./BoardList";
import { GoalBoardTransition } from "./GoalBoardTransition";
import { GoalProgressBar, goalDay, overdue } from "./Goals";

/** The size the board is drawn at before it is scaled into the thumbnail. */
const PREVIEW = { width: 800, height: 212 };
// Use the thumbnail's width minus the frame's two 1px borders.
const frameWidth = "(100cqw - 2px)";
const frameSize = {
  height: `min(${PREVIEW.height}px, calc(${frameWidth} * ${PREVIEW.height / PREVIEW.width}))`,
};
const responsiveTransform = `scale(min(1, calc(${frameWidth} / ${PREVIEW.width}px)))`;
const previewSize = {
  width: `max(${PREVIEW.width}px, 100%)`,
  height: PREVIEW.height,
};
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
  goal: Goal;
  tasks: Task[];
  stages: FlowStage[];
  view: BoardView;
  names: string[];
  onEnter: (id: string) => void;
  /** The goal's actions, at a point, given back to the thumbnail when they close. */
  onMenu?: (x: number, y: number, trigger: HTMLElement, goal: Goal) => void;
}) {
  const frame = useRef<HTMLSpanElement>(null);
  const preview = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const element = frame.current;
    const content = preview.current;
    if (!element || !content) return;
    // Let browsers with CSS length division size the frame and preview in the same frame.
    if (CSS.supports("transform", responsiveTransform)) {
      content.style.transform = responsiveTransform;
      return;
    }
    const fit = (width: number) => {
      const scale = Math.min(1, width / PREVIEW.width);
      content.style.transform = `scale(${scale})`;
    };
    fit(element.clientWidth);
    const observer = new ResizeObserver(([entry]) => {
      fit(entry.contentRect.width);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const open = tasks.filter((task) => task.status !== "done");
  const done = tasks.filter((task) => task.status === "done");
  const { id } = goal;
  return (
    // Not a <button>: the board drawn inside has buttons of its own.
    <div
      role="button"
      tabIndex={0}
      data-goal-thumbnail={id}
      className="goal-thumbnail"
      onClick={() => onEnter(id)}
      onContextMenu={(event) => {
        event.preventDefault();
        onMenu?.(event.clientX, event.clientY, event.currentTarget, goal);
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onEnter(id);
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
        {goal.version && <span className="version-tag">{goal.version}</span>}
        <strong className="truncate">{goal.name}</strong>
        <span className="count">
          {t("{0} of {1}", [done.length, tasks.length])}
        </span>
      </span>
      <span className="goal-thumbnail-progress">
        <GoalProgressBar bar goal={goal} tasks={tasks} />
        {goal.targetDate && (
          <span
            className={`goal-thumbnail-date ${overdue(goal) ? "late" : ""}`}
          >
            {t("Due {0}", [goalDay(goal.targetDate)])}
          </span>
        )}
      </span>
      <GoalBoardTransition goalId={id}>
        <span
          className="goal-thumbnail-frame"
          data-goal-board-anchor={id}
          ref={frame}
          style={frameSize}
        >
          <span
            className="goal-preview-content"
            ref={preview}
            inert
            style={previewSize}
          >
            {view === "list" ? (
              <BoardList
                previewLimit={3}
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
                previewLimit={3}
                allAreaNames={names}
                tasks={open}
                stages={stages}
                concluded={done.length ? done : undefined}
                onMove={none}
                onOpen={none}
              />
            )}
          </span>
        </span>
      </GoalBoardTransition>
    </div>
  );
});
