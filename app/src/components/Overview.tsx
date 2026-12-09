import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { errorMessage, handoffEvents } from "../lib/api";
import { locale, t } from "../lib/i18n";
import {
  deliveredAt,
  overviewActivity,
  overviewDays,
  type OverviewActivity,
  type OverviewPeriod,
} from "../lib/overview";
import {
  boardStatuses,
  byPosition,
  dateTime,
  isAgentWorking,
  statusTitle,
  type Goal,
  type Project,
  type Task,
  type TaskEvent,
} from "../lib/types";
import { goalDay } from "./Goals";
import { Icon } from "./Icon";
import { Modal } from "./Modal";
import { ProjectMark } from "./ProjectMark";
import { RollingCount } from "./RollingCount";
import { Select } from "./Select";
import { projectColor } from "./Sidebar";
import "../styles/overview.css";

const shortDay = new Intl.DateTimeFormat(locale, {
  day: "numeric",
  month: "short",
});
const weekday = new Intl.DateTimeFormat(locale, { weekday: "short" });
const date = (time: number) => new Date(time * 1000);
const sortUpdated = (a: Task, b: Task) => b.updatedAt - a.updatedAt;
const listPage = 50;
const [openCountPrefix, openCountSuffix] = t("{0} open", ["{0}"]).split("{0}");

export function OverviewFilters({
  projects,
  projectId,
  period,
  onProject,
  onPeriod,
}: {
  projects: Project[];
  projectId: string;
  period: OverviewPeriod;
  onProject: (id: string) => void;
  onPeriod: (period: OverviewPeriod) => void;
}) {
  return (
    <div
      className="overview-filters"
      role="group"
      aria-label={t("Overview filters")}
    >
      <Select
        className="filter-select overview-project-filter"
        size="sm"
        align="end"
        popupMinWidth={288}
        popupMaxHeight={360}
        label={t("Project")}
        search={t("Find project…")}
        value={projectId}
        onChange={onProject}
        options={[
          { value: "", label: t("All projects") },
          ...projects.map((project) => ({
            value: project.id,
            label: project.name,
            icon: <ProjectMark project={project} plain />,
          })),
        ]}
      />
      <Select<OverviewPeriod>
        className="filter-select"
        size="sm"
        align="end"
        popupMinWidth={220}
        label={t("Activity and delivery period")}
        value={period}
        onChange={onPeriod}
        options={[
          { value: "7", label: t("Last 7 days") },
          { value: "14", label: t("Last 14 days") },
        ]}
      />
    </div>
  );
}

type Details =
  | { kind: "activity"; day?: number }
  | { kind: "working" | "queue" | "open" | "delivered" | "goals" };
interface Row {
  id: string;
  title: string;
  meta: string;
  tone?: string;
  time?: number;
  open: () => void;
}
interface Group {
  title?: string;
  rows: Row[];
}

function DashboardRow({ row }: { row: Row }) {
  return (
    <button type="button" className="dashboard-row" onClick={row.open}>
      {row.tone && (
        <i
          className="dashboard-swatch"
          style={{ background: row.tone }}
          aria-hidden="true"
        />
      )}
      <span className="dashboard-row-copy">
        <strong className="truncate" title={row.title}>
          {row.title}
        </strong>
        <small>{row.meta}</small>
      </span>
      {row.time !== undefined && (
        <time dateTime={date(row.time).toISOString()}>
          {dateTime(row.time)}
        </time>
      )}
    </button>
  );
}

export function Overview({
  projects,
  tasks,
  goals,
  projectId,
  period,
  revision,
  onOpenProject,
  onOpenTask,
  onOpenGoal,
}: {
  projects: Project[];
  tasks: Task[];
  goals: Goal[];
  projectId: string;
  period: OverviewPeriod;
  revision: number;
  onOpenProject: (id: string) => void;
  onOpenTask: (task: Task) => void;
  onOpenGoal: (goal: Goal) => void;
}) {
  const [today, setToday] = useState(() => new Date());
  const [events, setEvents] = useState<TaskEvent[] | null>(null);
  const [failure, setFailure] = useState("");
  const [retry, setRetry] = useState(0);
  const [details, setDetails] = useState<Details | null>(null);
  const [limit, setLimit] = useState(listPage);
  const bounds = overviewDays(today, Number(period));
  const first = bounds[0];
  const end = bounds[bounds.length - 1];
  const since = overviewDays(today, 14)[0];

  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = new Date();
      setToday((previous) =>
        previous.toDateString() === now.toDateString() ? previous : now,
      );
    }, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let live = true;
    handoffEvents(since).then(
      (list) => {
        if (!live) return;
        setEvents(list);
        setFailure("");
      },
      (error) => {
        if (live) setFailure(errorMessage(error));
      },
    );
    return () => {
      live = false;
    };
  }, [since, revision, retry]);

  const scopedProjects = projectId
    ? projects.filter((project) => project.id === projectId)
    : projects;
  const projectNames = useMemo(
    () => new Map(projects.map((project) => [project.id, project.name])),
    [projects],
  );
  const scopedTasks = useMemo(
    () =>
      projectId ? tasks.filter((task) => task.projectId === projectId) : tasks,
    [projectId, tasks],
  );
  const scopedGoals = useMemo(
    () =>
      projectId ? goals.filter((goal) => goal.projectId === projectId) : goals,
    [projectId, goals],
  );
  const activity = useMemo(
    () =>
      events
        ? overviewActivity(events, scopedTasks, scopedGoals, first, end)
        : [],
    [events, scopedTasks, scopedGoals, first, end],
  );
  const days = bounds.slice(0, -1).map((start, index) => ({
    start,
    count: activity.filter(
      (entry) => entry.at >= start && entry.at < bounds[index + 1],
    ).length,
  }));
  const openTasks = scopedTasks.filter((task) => task.status !== "done");
  const working = openTasks.filter(isAgentWorking).sort(sortUpdated);
  const queue = openTasks
    .filter((task) => task.assignee === "agent" && task.status === "todo")
    .sort(byPosition);
  const delivered = scopedTasks
    .filter(
      (task) =>
        task.status === "done" &&
        deliveredAt(task) >= first &&
        deliveredAt(task) < end,
    )
    .sort((a, b) => deliveredAt(b) - deliveredAt(a));
  const activeGoals = scopedGoals.filter((goal) => goal.completedAt === null);
  const activeProjectCount = new Set(activeGoals.map((goal) => goal.projectId))
    .size;
  const completedGoals = scopedGoals
    .filter(
      (goal) =>
        goal.completedAt !== null &&
        goal.completedAt >= first &&
        goal.completedAt < end,
    )
    .sort((a, b) => b.completedAt! - a.completedAt!);

  const projectCounts = new Map<string, Record<string, number>>();
  const progress = new Map<string, { total: number; done: number }>();
  for (const task of scopedTasks) {
    if (task.status !== "done") {
      const counts = projectCounts.get(task.projectId) ?? {};
      counts[task.status] = (counts[task.status] ?? 0) + 1;
      projectCounts.set(task.projectId, counts);
    }
    if (task.goalId) {
      const count = progress.get(task.goalId) ?? { total: 0, done: 0 };
      count.total++;
      if (task.status === "done") count.done++;
      progress.set(task.goalId, count);
    }
  }

  const open = (value: Details) => {
    setLimit(listPage);
    setDetails(value);
  };
  const openTask = (task: Task) => {
    setDetails(null);
    onOpenTask(task);
  };
  const openGoal = (goal: Goal) => {
    setDetails(null);
    onOpenGoal(goal);
  };
  const withProject = (id: string, label: string) =>
    [label, projectNames.get(id)].filter(Boolean).join(" · ");
  const taskRow = (task: Task): Row => ({
    id: task.id,
    title: task.title,
    meta: withProject(task.projectId, statusTitle[task.status]),
    tone: statusTone[task.status],
    time: task.status === "done" ? deliveredAt(task) : undefined,
    open: () => openTask(task),
  });
  const goalRow = (goal: Goal): Row => ({
    id: goal.id,
    title: goal.name,
    meta: withProject(
      goal.projectId,
      goal.targetDate ? goalDay(goal.targetDate) : "",
    ),
    time: goal.completedAt ?? undefined,
    open: () => openGoal(goal),
  });
  const activityRow = (entry: OverviewActivity): Row => {
    if ("goal" in entry)
      return {
        ...goalRow(entry.goal),
        id: entry.id,
        time: entry.at,
        meta: withProject(entry.goal.projectId, t("Goal completed")),
        tone: "var(--success)",
      };
    const label =
      "status" in entry
        ? t("Moved to “{0}”", [statusTitle[entry.status]])
        : t(
            entry.assignee === "agent"
              ? "Handed to the agent"
              : "Handed to you",
          );
    return {
      ...taskRow(entry.task),
      id: entry.id,
      time: entry.at,
      meta: withProject(entry.task.projectId, label),
      tone:
        "status" in entry
          ? statusTone[entry.status]
          : entry.assignee === "agent"
            ? "var(--agent)"
            : "var(--accent)",
    };
  };

  let detailTitle = "";
  let groups: Group[] = [];
  if (details) {
    switch (details.kind) {
      case "activity": {
        const day = details.day;
        detailTitle =
          day === undefined
            ? t("Recent activity")
            : t("Activity on {0}", [shortDay.format(date(day))]);
        const next = day === undefined ? end : overviewDays(date(day), 1)[1];
        const rows =
          day === undefined
            ? activity
            : activity.filter(
                (entry) => entry.at >= day && entry.at < (next ?? end),
              );
        groups = [{ rows: rows.map(activityRow) }];
        break;
      }
      case "working":
      case "queue":
        detailTitle = t(
          details.kind === "working" ? "Working" : "Agent's queue",
        );
        groups = [
          { rows: (details.kind === "working" ? working : queue).map(taskRow) },
        ];
        break;
      case "open":
        detailTitle = t("Open tasks");
        groups = boardStatuses.map((status) => ({
          title: statusTitle[status],
          rows: openTasks.filter((task) => task.status === status).map(taskRow),
        }));
        break;
      case "delivered":
        detailTitle = t("Deliveries");
        groups = [
          { title: t("Tasks completed"), rows: delivered.map(taskRow) },
          { title: t("Goals completed"), rows: completedGoals.map(goalRow) },
        ];
        break;
      case "goals":
        detailTitle = t("Goals");
        groups = [
          { title: t("Active goals"), rows: activeGoals.map(goalRow) },
          { title: t("Goals completed"), rows: completedGoals.map(goalRow) },
        ];
        break;
    }
  }
  const groupCount = groups.reduce((sum, group) => sum + group.rows.length, 0);
  let remaining = limit;
  const last = working[0];
  const next = queue[0];

  return (
    <div className="page scroll">
      <div className="page-inner wide overview-dashboard">
        <div className="dashboard-grid">
          <section
            className="dashboard-panel dashboard-activity"
            aria-labelledby="overview-activity"
          >
            <header className="dashboard-heading">
              <h2 id="overview-activity">{t("Recent activity")}</h2>
              <button
                type="button"
                className="button small"
                disabled={!events}
                onClick={() => open({ kind: "activity" })}
              >
                {t("View activity")} <Icon name="chevronRight" size={12} />
              </button>
            </header>
            {failure && (
              <div className="dashboard-error" role="status">
                {t("Couldn't read the tasks' history.")} {failure}
                <button
                  type="button"
                  className="button small"
                  onClick={() => setRetry((value) => value + 1)}
                >
                  {t("Retry")}
                </button>
              </div>
            )}
            {!events ? (
              <p className="dashboard-empty">{!failure && t("Loading…")}</p>
            ) : (
              <>
                <div className="dashboard-activity-figure">
                  <div className="dashboard-total">
                    <strong>
                      <DashboardCount value={activity.length} />
                    </strong>
                    <small>{t("Changes in the period")}</small>
                  </div>
                  <div
                    className="dashboard-calendar"
                    role="group"
                    aria-label={t("Daily activity")}
                  >
                    <span />
                    {days.slice(0, 7).map(({ start }) => (
                      <small key={start}>{weekday.format(date(start))}</small>
                    ))}
                    {days.map(({ start, count }, index) => {
                      const isToday = index === days.length - 1;
                      const day = shortDay.format(date(start));
                      const label = t(
                        count === 1 ? "{0} · 1 change" : "{0} · {1} changes",
                        [day, count],
                      );
                      return (
                        <CalendarDay
                          key={start}
                          label={label}
                          day={day}
                          isToday={isToday}
                          weekStart={index % 7 === 0}
                          count={count}
                          onOpen={() => open({ kind: "activity", day: start })}
                        />
                      );
                    })}
                  </div>
                  <div className="dashboard-calendar-key" aria-hidden="true">
                    <span>{t("Less")}</span>
                    {[0, 1, 2, 3, 4].map((level) => (
                      <i
                        className="dashboard-tile"
                        key={level}
                        data-level={level}
                      />
                    ))}
                    <span>{t("More")}</span>
                  </div>
                </div>
                {activity[0] ? (
                  <DashboardRow row={activityRow(activity[0])} />
                ) : (
                  <p className="dashboard-empty">
                    {t("No changes in this period.")}
                  </p>
                )}
              </>
            )}
          </section>
          <section
            className="dashboard-panel dashboard-agent"
            aria-labelledby="overview-agent"
          >
            <header className="dashboard-heading">
              <h2 id="overview-agent">
                <i className="dashboard-agent-mark" aria-hidden="true" />
                {t("With the agent")}
              </h2>
            </header>
            <AgentMeter working={working.length} queued={queue.length} />
            <div className="dashboard-agent-counts">
              <button
                type="button"
                className="dashboard-link"
                onClick={() => open({ kind: "working" })}
              >
                <strong>
                  <DashboardCount value={working.length} />
                </strong>{" "}
                {t("in progress|overview")}{" "}
                <Icon name="chevronRight" size={12} />
              </button>
              <button
                type="button"
                className="dashboard-link"
                onClick={() => open({ kind: "queue" })}
              >
                <strong>
                  <DashboardCount value={queue.length} />
                </strong>{" "}
                {t("in queue")} <Icon name="chevronRight" size={12} />
              </button>
            </div>
            {last && (
              <div className="dashboard-agent-task">
                <small>
                  {t("Last update {0}", [dateTime(last.updatedAt)])}
                </small>
                <DashboardRow
                  row={{
                    ...taskRow(last),
                    meta: projectNames.get(last.projectId) ?? "",
                    tone: undefined,
                  }}
                />
              </div>
            )}
            {next && (
              <div className="dashboard-agent-task">
                <small>{t("Next in the agent's queue")}</small>
                <DashboardRow
                  row={{
                    ...taskRow(next),
                    meta: projectNames.get(next.projectId) ?? "",
                    tone: undefined,
                  }}
                />
              </div>
            )}
            {!last && !next && (
              <p className="dashboard-empty">{t("The agent has no task.")}</p>
            )}
          </section>
        </div>
        <section
          className="dashboard-metrics"
          aria-label={t("Workspace summary")}
        >
          <Metric
            value={openTasks.length}
            title={t("Open tasks")}
            note={t("{0} in review", [
              openTasks.filter((task) => task.status === "review").length,
            ])}
            tone="var(--accent)"
            onOpen={() => open({ kind: "open" })}
          />
          <Metric
            value={delivered.length}
            title={t("Tasks completed")}
            note={t(
              completedGoals.length === 1
                ? "1 goal completed"
                : "{0} goals completed",
              [completedGoals.length],
            )}
            tone="var(--success)"
            onOpen={() => open({ kind: "delivered" })}
          />
          <Metric
            value={activeGoals.length}
            title={t("Active goals")}
            note={t(
              activeProjectCount === 1
                ? "Across 1 project"
                : "Across {0} projects",
              [activeProjectCount],
            )}
            tone="var(--agent-ink)"
            onOpen={() => open({ kind: "goals" })}
          />
        </section>
        <div className="dashboard-grid">
          <section
            className="dashboard-panel"
            aria-labelledby="overview-projects"
          >
            <header className="dashboard-heading">
              <h2 id="overview-projects">{t("Projects")}</h2>
              <small>{scopedProjects.length}</small>
            </header>
            <p className="dashboard-subtitle">{t("Open tasks by status")}</p>
            <div className="dashboard-projects">
              {scopedProjects.map((project) => {
                const counts = projectCounts.get(project.id) ?? {};
                const total = boardStatuses.reduce(
                  (sum, status) => sum + (counts[status] ?? 0),
                  0,
                );
                let offset = 0;
                return (
                  <button
                    type="button"
                    className="dashboard-project"
                    key={project.id}
                    onClick={() => onOpenProject(project.id)}
                  >
                    <span className="dashboard-project-name">
                      <i
                        className="dashboard-swatch"
                        style={{ background: projectColor(project) }}
                        aria-hidden="true"
                      />
                      <strong className="truncate" title={project.name}>
                        {project.name}
                      </strong>
                    </span>
                    <span
                      className="dashboard-strip"
                      role="img"
                      aria-label={boardStatuses
                        .map(
                          (status) =>
                            statusTitle[status] + ": " + (counts[status] ?? 0),
                        )
                        .join(", ")}
                    >
                      {boardStatuses.map((status) => {
                        const count = counts[status] ?? 0;
                        const start = offset;
                        offset += count;
                        return (
                          <span
                            key={status}
                            title={statusTitle[status] + ": " + count}
                            style={
                              {
                                "--start": (start / (total || 1)) * 100 + "%",
                                "--end": (offset / (total || 1)) * 100 + "%",
                                background: statusTone[status],
                              } as CSSProperties
                            }
                          />
                        );
                      })}
                    </span>
                    <small>
                      {openCountPrefix}
                      <DashboardCount value={total} />
                      {openCountSuffix}
                    </small>
                  </button>
                );
              })}
            </div>
            <div className="dashboard-legend">
              {boardStatuses.map((status) => (
                <span key={status}>
                  <i
                    className="dashboard-swatch"
                    style={{ background: statusTone[status] }}
                    aria-hidden="true"
                  />
                  {statusTitle[status]}
                </span>
              ))}
            </div>
          </section>
          <section className="dashboard-panel" aria-labelledby="overview-goals">
            <header className="dashboard-heading">
              <h2 id="overview-goals">{t("Active goals")}</h2>
              <button
                type="button"
                className="button small"
                onClick={() => open({ kind: "goals" })}
              >
                {t("View all goals")} <Icon name="chevronRight" size={12} />
              </button>
            </header>
            {activeGoals.length === 0 && (
              <p className="dashboard-empty">{t("No active goals.")}</p>
            )}
            {activeGoals.slice(0, 5).map((goal) => {
              const { total, done } = progress.get(goal.id) ?? {
                total: 0,
                done: 0,
              };
              return (
                <button
                  type="button"
                  key={goal.id}
                  className="dashboard-goal"
                  onClick={() => openGoal(goal)}
                >
                  <span className="dashboard-row-copy">
                    <strong className="truncate" title={goal.name}>
                      {goal.name}
                    </strong>
                    <small>{goalRow(goal).meta}</small>
                  </span>
                  <span
                    className="dashboard-goal-progress"
                    aria-label={t("{0} of {1} tasks completed", [done, total])}
                  >
                    <span aria-hidden="true">
                      <RollingCount value={done} animateOnMount />/
                      <RollingCount value={total} animateOnMount />
                    </span>
                    <span className="dashboard-progress">
                      <i
                        style={
                          {
                            "--progress":
                              (total ? (done / total) * 100 : 0) + "%",
                          } as CSSProperties
                        }
                      />
                    </span>
                  </span>
                </button>
              );
            })}
          </section>
        </div>
        {details && (
          <Modal
            title={detailTitle}
            onClose={() => setDetails(null)}
            className="dashboard-modal"
          >
            <div className="modal-body dashboard-modal-body">
              {groupCount === 0 ? (
                <p className="dashboard-empty">{t("Nothing to show here.")}</p>
              ) : (
                groups.map((group, index) => {
                  const rows = group.rows.slice(0, remaining);
                  remaining -= rows.length;
                  return (
                    rows.length > 0 && (
                      <section key={index}>
                        {group.title && <h3>{group.title}</h3>}
                        {rows.map((row) => (
                          <DashboardRow key={row.id} row={row} />
                        ))}
                      </section>
                    )
                  );
                })
              )}
              {groupCount > limit && (
                <button
                  type="button"
                  className="button"
                  onClick={() => setLimit((value) => value + listPage)}
                >
                  {t("Show more")}
                </button>
              )}
            </div>
          </Modal>
        )}
      </div>
    </div>
  );
}

const statusTone = {
  backlog: "var(--ink-off)",
  todo: "var(--s-todo)",
  inProgress: "var(--s-inProgress)",
  review: "var(--s-review)",
  done: "var(--s-done)",
};

function CalendarDay({
  day,
  weekStart,
  isToday,
  count,
  label,
  onOpen,
}: {
  day: string;
  weekStart: boolean;
  isToday: boolean;
  count: number;
  label: string;
  onOpen: () => void;
}) {
  const strength =
    count >= 4 ? 100 - 26 / (1 + (count - 4) / 14) + "%" : undefined;
  return (
    <>
      {weekStart && <small className="dashboard-week">{day}</small>}
      <button
        type="button"
        className="dashboard-tile"
        data-level={Math.min(count, 4)}
        style={{ "--tile-strength": strength } as CSSProperties}
        title={label}
        aria-label={label}
        aria-current={isToday ? "date" : undefined}
        onClick={onOpen}
      >
        <RollingCount value={count} animateOnMount />
      </button>
    </>
  );
}

function AgentMeter({ working, queued }: { working: number; queued: number }) {
  const total = working + queued;
  const segments = Math.min(24, total);
  const active =
    total > 24 && working && queued
      ? Math.max(1, Math.min(23, Math.round((working / total) * segments)))
      : Math.min(working, segments);
  return (
    <div className="dashboard-meter" aria-hidden="true">
      {Array.from({ length: 24 }, (_, index) => (
        <i
          className={index < active ? "active" : ""}
          key={index}
          style={
            {
              "--share":
                index < (segments || 1) ? 100 / (segments || 1) + "%" : "0%",
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}

function DashboardCount({ value }: { value: number }) {
  return (
    <>
      <RollingCount value={value} animateOnMount />
      <span className="sr-only">{value}</span>
    </>
  );
}

function Metric({
  value,
  title,
  note,
  tone,
  onOpen,
}: {
  value: number;
  title: string;
  note: string;
  tone: string;
  onOpen: () => void;
}) {
  return (
    <button type="button" className="dashboard-metric" onClick={onOpen}>
      <strong style={{ color: tone }}>
        <DashboardCount value={value} />
      </strong>
      <span>
        <b>{title}</b>
        <small>{note}</small>
      </span>
      <Icon name="chevronRight" size={12} />
    </button>
  );
}
