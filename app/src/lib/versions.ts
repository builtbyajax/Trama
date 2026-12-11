import type { Goal, Task } from "./types";
const parts = (version: string) => version.split(".").map((p) => Number(p));
/** Compares versions part by part as numbers; text that isn't a number sorts after. */
function compareVersions(a: string, b: string) {
  const x = parts(a);
  const y = parts(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const p = x[i] ?? -1;
    const q = y[i] ?? -1;
    if (Number.isNaN(p) || Number.isNaN(q))
      return a.localeCompare(b, undefined, { numeric: true });
    if (p !== q) return p - q;
  }
  return 0;
}
export function overviewGoals(goals: Goal[]) {
  return [...goals].sort(
    (a, b) =>
      Number(a.completedAt !== null) - Number(b.completedAt !== null) ||
      (a.version === null
        ? b.version === null
          ? 0
          : 1
        : b.version === null
          ? -1
          : compareVersions(a.version, b.version)) ||
      a.position - b.position ||
      a.name.localeCompare(b.name),
  );
}

/** Where a goal stands: concluded, started once a task moved past To do, or not started. */
export type GoalStage = "started" | "waiting" | "concluded";
export function goalStage(goal: Goal, tasks: Task[]): GoalStage {
  if (goal.completedAt !== null) return "concluded";
  return tasks.some(
    (task) =>
      task.goalId === goal.id &&
      (task.status === "done" ||
        task.status === "review" ||
        task.status === "inProgress"),
  )
    ? "started"
    : "waiting";
}

/** The same open-goal order drives both the overview and adjacent-goal shortcuts. */
export const openOverviewGoals = (goals: Goal[]) =>
  overviewGoals(goals).filter((goal) => goal.completedAt === null);
