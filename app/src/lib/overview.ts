import type { Goal, Project, Task, TaskEvent, TaskStatus } from "./types";

export type OverviewPeriod = "7" | "14" | "21" | "30" | "40";
export const defaultOverviewPeriod: OverviewPeriod = "40";

export function recentOverviewProjects(
  projects: Project[],
  tasks: Task[],
  goals: Goal[],
) {
  const latest = new Map(
    projects.map((project) => [project.id, project.createdAt]),
  );
  const record = (id: string, at: number) => {
    const previous = latest.get(id);
    if (previous !== undefined && at > previous) latest.set(id, at);
  };
  for (const task of tasks) record(task.projectId, task.updatedAt);
  for (const goal of goals)
    record(goal.projectId, Math.max(goal.createdAt, goal.completedAt ?? 0));
  return [...projects]
    .sort(
      (a, b) =>
        latest.get(b.id)! - latest.get(a.id)! || b.createdAt - a.createdAt,
    )
    .slice(0, 7);
}

export function overviewDays(now: Date, count: number) {
  return Array.from({ length: count + 1 }, (_, index) => {
    const day = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + index - count + 1,
    );
    return day.getTime() / 1000;
  });
}

export type OverviewActivity = {
  id: string;
  at: number;
} & (
  | { task: Task; status: TaskStatus }
  | { task: Task; assignee: "agent" | "user" }
  | { goal: Goal }
);

export const deliveredAt = (task: Task) => task.archivedAt ?? task.updatedAt;

export function overviewActivity(
  events: TaskEvent[],
  tasks: Task[],
  goals: Goal[],
  start: number,
  end: number,
) {
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const entries: OverviewActivity[] = [];
  const recordedDone = new Set<string>();
  for (const event of events) {
    const task = byId.get(event.taskId);
    if (!task || event.createdAt < start || event.createdAt >= end) continue;
    const base = { id: event.id, at: event.createdAt, task };
    if (event.kind === "status") {
      if (event.value === "done") recordedDone.add(task.id);
      switch (event.value) {
        case "done":
        case "backlog":
        case "todo":
        case "inProgress":
        case "review":
          entries.push({ ...base, status: event.value });
      }
    } else if (
      event.kind === "assignee" &&
      (event.value === "agent" || event.value === "user")
    ) {
      entries.push({ ...base, assignee: event.value });
    }
  }
  for (const task of tasks) {
    const at = deliveredAt(task);
    if (
      task.status === "done" &&
      at >= start &&
      at < end &&
      !recordedDone.has(task.id)
    ) {
      entries.push({ id: "task:" + task.id, at, task, status: "done" });
    }
  }
  for (const goal of goals) {
    const at = goal.completedAt;
    if (at !== null && at >= start && at < end) {
      entries.push({ id: "goal:" + goal.id, at, goal });
    }
  }
  return entries.sort((a, b) => b.at - a.at);
}
