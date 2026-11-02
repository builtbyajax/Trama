import { taskStage } from "./flow";
import {
  byPosition,
  type FlowStage,
  type Task,
  type TaskStatus,
} from "./types";

export interface Section {
  /** The stage's id, or `status:` and the status when the project has no stage for it. */
  id: string;
  name: string | null;
  status: TaskStatus;
  stage?: FlowStage;
  tasks: Task[];
}

/** The stages of `statuses` in the order of the flow, each with its tasks in their manual order. */
export function laneSections(
  statuses: TaskStatus[],
  stages: FlowStage[],
  tasks: Task[],
): Section[] {
  const sections: Section[] = [];
  for (const status of statuses) {
    const own = stages
      .filter((stage) => stage.status === status)
      .sort((a, b) => a.position - b.position);
    for (const stage of own)
      sections.push({
        id: stage.id,
        name: null,
        status,
        stage,
        tasks: [],
      });
    // A status without a stage of its own shows only while it holds tasks, such as the To do the
    // agent's tasks arrive in when the flow has no stage there.
    if (!own.length && tasks.some((task) => task.status === status))
      sections.push({ id: `status:${status}`, name: null, status, tasks: [] });
  }
  for (const task of [...tasks].sort(byPosition)) {
    const stage = taskStage(task, stages);
    const section =
      sections.find((item) => item.stage && item.id === stage?.id) ??
      sections.find((item) => item.status === task.status);
    section?.tasks.push(task);
  }
  return sections;
}

/** A day with no move in a stage makes it stand out on the board. */
export const STALLED = 86_400;
export const isStalled = (task: Task, now = Date.now() / 1000) =>
  task.status !== "done" && now - task.updatedAt > STALLED;

/**
 * Who holds the stage's tasks when they all share one: you, or one agent. Mixed or empty, nobody
 * owns it yet.
 */
export function stageOwner(tasks: Task[]) {
  const who = new Set(
    tasks.map((task) =>
      task.assignee === "agent" ? `agent:${task.agentProfileId ?? ""}` : "user",
    ),
  );
  if (who.size !== 1) return null;
  const task = tasks[0];
  return { assignee: task.assignee, profileId: task.agentProfileId ?? null };
}
