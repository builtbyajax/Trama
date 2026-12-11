import { useState, type ReactNode } from "react";
import {
  ago,
  byPosition,
  isAgentWorking,
  type Goal,
  type Task,
  type TaskStatus,
} from "../lib/types";
import { t } from "../lib/i18n";
import { concludedDay } from "./Goals";

function span(value: number) {
  const minutes = Math.max(1, Math.round(value / 60));
  if (minutes < 60) return t("{0} min", [minutes]);
  const hours = Math.round(minutes / 60);
  return hours < 48
    ? t("{0} h", [hours])
    : t("{0} days", [Math.round(hours / 24)]);
}

const deliveredAt = (task: Task) => task.archivedAt ?? task.updatedAt;

export function ProjectPulse({
  tasks,
  goals,
  onOpenTask,
  onSendTask,
}: {
  tasks: Task[];
  goals: Goal[];
  onOpenTask: (task: Task) => void;
  onSendTask: (task: Task) => Promise<void>;
}) {
  const [sending, setSending] = useState(false);
  const now = Date.now() / 1000;
  const waiting = tasks
    .filter((task) => task.status === "review")
    .sort((a, b) => a.updatedAt - b.updatedAt);
  const working = tasks
    .filter(isAgentWorking)
    .sort((a, b) => b.updatedAt - a.updatedAt);
  const queue = tasks
    .filter((task) => task.status === "todo" && task.assignee === "agent")
    .sort(byPosition);
  const delivered = tasks
    .filter((task) => task.status === "done")
    .sort((a, b) => deliveredAt(b) - deliveredAt(a));
  const next =
    queue.length === 0
      ? tasks
          .filter((task) => task.status === "todo" && task.assignee === "user")
          .sort(byPosition)[0]
      : undefined;
  const [reviewTask] = waiting;
  const [activeTask] = working;
  const [queuedTask] = queue;
  const [deliveredTask] = delivered;
  const detail = (task: Task, time?: string) =>
    [time, goals.find((goal) => goal.id === task.goalId)?.name]
      .filter(Boolean)
      .join(" · ");

  return (
    <div className="project-pulse">
      <PulseCard
        status="review"
        label={t("With you · review")}
        count={waiting.length}
        title={reviewTask?.title ?? t("Nothing to review")}
        detail={
          reviewTask
            ? detail(
                reviewTask,
                t("Waiting {0}", [span(now - reviewTask.updatedAt)]),
              )
            : undefined
        }
        action={
          reviewTask ? (
            <button
              type="button"
              className="button pulse-action"
              onClick={() => onOpenTask(reviewTask)}
            >
              <span className="button-label">{t("Review")}</span>
            </button>
          ) : undefined
        }
      />
      <PulseCard
        status="inProgress"
        label={t("With the agent · working")}
        count={working.length}
        title={activeTask?.title ?? t("None right now")}
        detail={
          activeTask
            ? detail(
                activeTask,
                t("Last update {0}", [ago(activeTask.updatedAt, now)]),
              )
            : t("The agent is idle and ready for a task")
        }
        onOpen={activeTask ? () => onOpenTask(activeTask) : undefined}
      />
      <PulseCard
        status="todo"
        label={t("Agent's queue")}
        count={queue.length}
        title={queuedTask?.title ?? t("Empty|agent queue")}
        detail={
          queuedTask
            ? detail(queuedTask)
            : next
              ? t("Next in line for you: {0}", [next.title])
              : undefined
        }
        onOpen={queuedTask ? () => onOpenTask(queuedTask) : undefined}
        action={
          next ? (
            <button
              type="button"
              className="button pulse-action"
              disabled={sending}
              onClick={() => {
                setSending(true);
                void onSendTask(next).finally(() => setSending(false));
              }}
            >
              <span className="button-label">{t("Send to agent")}</span>
            </button>
          ) : undefined
        }
      />
      <PulseCard
        status="done"
        label={t("Delivered")}
        count={delivered.length}
        title={deliveredTask?.title ?? t("No deliveries yet")}
        detail={
          deliveredTask
            ? detail(deliveredTask, concludedDay(deliveredAt(deliveredTask)))
            : undefined
        }
        action={
          deliveredTask ? (
            <button
              type="button"
              className="button pulse-action"
              onClick={() => onOpenTask(deliveredTask)}
            >
              <span className="button-label">{t("Open task")}</span>
            </button>
          ) : undefined
        }
      />
    </div>
  );
}

function PulseCard({
  status,
  label,
  count,
  title,
  detail,
  onOpen,
  action,
}: {
  status: TaskStatus;
  label: string;
  count: number;
  title: string;
  detail?: string;
  onOpen?: () => void;
  action?: ReactNode;
}) {
  return (
    <article className="project-pulse-card" data-status={status}>
      <div className="pulse-heading">
        <h2 className="pulse-label">{label}</h2>
        <span className="pulse-count">{count}</span>
      </div>
      {onOpen ? (
        <button
          type="button"
          className="pulse-title truncate"
          data-tooltip={title}
          onClick={onOpen}
        >
          {title}
        </button>
      ) : (
        <p className="pulse-title truncate" data-tooltip={title}>
          {title}
        </p>
      )}
      {detail ? (
        <p className="pulse-detail truncate" data-tooltip={detail}>
          {detail}
        </p>
      ) : null}
      {action ? <div className="pulse-actions">{action}</div> : null}
    </article>
  );
}
