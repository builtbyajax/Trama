import type { FlowStage, Task } from "./types";
import { t, type Key } from "./i18n";
const defaultNames: Record<string, Key> = {
  define: "Backlog",
  ready: "To do",
  implement: "Working",
  approve: "In review",
  done: "Delivered",
};
export const stageName = (stage: FlowStage) => {
  const title = defaultNames[stage.id.slice(stage.projectId.length + 1)];
  return title === stage.name ? t(title) : stage.name;
};
export function taskStage(task: Task, stages: FlowStage[]) {
  return (
    stages.find((s) => s.id === task.flowStageId && s.status === task.status) ??
    stages.find(
      (s) =>
        s.id ===
          `${task.projectId}:${{ backlog: "define", todo: "ready", inProgress: "implement", review: "approve", done: "done" }[task.status]}` &&
        s.status === task.status,
    ) ??
    stages.find((s) => s.status === task.status)
  );
}
