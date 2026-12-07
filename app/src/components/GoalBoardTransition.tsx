import { ViewTransition, type ReactNode } from "react";

/** Matches the open board with its frame on the project Home during a zoom out. */
export function GoalBoardTransition({
  goalId,
  children,
}: {
  goalId: string | null;
  children: ReactNode;
}) {
  return (
    <ViewTransition
      name={
        goalId === null
          ? undefined
          : `goal-board-${goalId === "*" ? "all-tasks" : CSS.escape(goalId || "loose")}`
      }
      default="none"
      share={{ default: "none", "goal-overview": "goal-board-overview" }}
    >
      {children}
    </ViewTransition>
  );
}
