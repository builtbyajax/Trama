import { useMemo } from "react";
import { ago, isAgentWorking, type Task } from "../lib/types";
import { t } from "../lib/i18n";
import { Holder } from "./Overview";

const seconds = () => Date.now() / 1000;
const span = (value: number) => {
  const minutes = Math.max(1, Math.round(value / 60));
  if (minutes < 60) return t("{0} min", [minutes]);
  const hours = Math.round(minutes / 60);
  return hours < 48
    ? t("{0} h", [hours])
    : t("{0} days", [Math.round(hours / 24)]);
};

/**
 * Three numbers of one project, as on the Overview: what waits for you, the agents at work and
 * what is queued for them.
 */
export function ProjectPulse({
  tasks,
  onOpenTask,
}: {
  /** The project's open tasks. */
  tasks: Task[];
  onOpenTask: (task: Task) => void;
}) {
  const now = seconds();
  const { waiting, working, queue } = useMemo(
    () => ({
      waiting: tasks
        .filter((task) => task.status === "review")
        .sort((a, b) => a.updatedAt - b.updatedAt),
      working: tasks.filter(isAgentWorking),
      queue: tasks
        .filter((task) => task.assignee === "agent" && task.status === "todo")
        .sort((a, b) => a.position - b.position),
    }),
    [tasks],
  );
  return (
    <div className="ov-holders project-pulse">
      <Holder
        tone="user"
        count={waiting.length}
        title={t("With you, waiting for review")}
        detail={
          waiting.length
            ? t("waiting {0}", [span(now - waiting[0].updatedAt)])
            : t("nothing to review")
        }
        onOpen={waiting.length ? () => onOpenTask(waiting[0]) : undefined}
      />
      <Holder
        tone="agent"
        count={working.length}
        title={t("With the agent, working")}
        detail={
          working.length
            ? t("last update {0}", [
                ago(Math.max(...working.map((task) => task.updatedAt)), now),
              ])
            : t("none right now")
        }
        onOpen={working.length ? () => onOpenTask(working[0]) : undefined}
      />
      <Holder
        tone={queue.length ? "agent" : "idle"}
        count={queue.length}
        title={t("Agent's queue")}
        detail={
          queue.length
            ? t("next up is “{0}”", [queue[0].title])
            : t("empty|queue")
        }
        onOpen={queue.length ? () => onOpenTask(queue[0]) : undefined}
      />
    </div>
  );
}
