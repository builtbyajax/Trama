import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { attachScrollFade } from "../hooks/scrollFade";
import { agentColor, presenceTitle, useAgentProfiles } from "../lib/agents";
import { errorMessage, handoffEvents } from "../lib/api";
import { locale, t } from "../lib/i18n";
import { pageRevealTiming } from "../lib/pageReveal";
import {
  defaultOverviewPeriod,
  deliveredAt,
  overviewActivity,
  overviewDays,
  recentOverviewProjects,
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
  type TaskStatus,
} from "../lib/types";
import { AgentBot } from "./AgentBot";
import { FilterPill } from "./FilterPill";
import { goalDay } from "./Goals";
import { Icon, StatusIcon, type IconName } from "./Icon";
import { LoadError } from "./LoadError";
import { SkeletonLine } from "./Loading";
import { Modal } from "./Modal";
import { ProjectMark } from "./ProjectMark";
import { RollingCount } from "./RollingCount";
import { Select } from "./Select";
import { ContextMenu } from "./Sidebar";
import "../styles/overview.css";

const shortDay = new Intl.DateTimeFormat(locale, {
  day: "numeric",
  month: "short",
});
const weekday = new Intl.DateTimeFormat(locale, { weekday: "short" });
const fullDay = new Intl.DateTimeFormat(locale, {
  weekday: "long",
  day: "numeric",
  month: "long",
});
const date = (time: number) => new Date(time * 1000);
const sortUpdated = (a: Task, b: Task) => b.updatedAt - a.updatedAt;
const listPage = 50;
const wideCalendarColumns = 8;
const dashboardRevealStyle = {
  "--dashboard-block-stagger": `${pageRevealTiming.stagger}ms`,
} as CSSProperties;
const dashboardMotionOrder = (order: number) =>
  ({ "--dashboard-motion-order": order }) as CSSProperties;
const [openCountPrefix, openCountSuffix] = t("{0} open", ["{0}"]).split("{0}");
const openStatuses = boardStatuses.filter((status) => status !== "done");
const periodLabels = {
  "7": "Last 7 days",
  "14": "Last 14 days",
  "21": "Last 21 days",
  "30": "Last 30 days",
  "40": "Last 40 days",
} as const;
const periodOptions = (Object.keys(periodLabels) as OverviewPeriod[]).map(
  (value) => ({ value, label: t(periodLabels[value]) }),
);
const maxOverviewDays = Math.max(
  ...periodOptions.map(({ value }) => Number(value)),
);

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
      <OverviewProjectFilter
        projects={projects}
        projectId={projectId}
        onProject={onProject}
      />
      <Select<OverviewPeriod>
        filterPill={{
          label: t("Activity and delivery period"),
          onClear:
            period !== defaultOverviewPeriod
              ? () => onPeriod(defaultOverviewPeriod)
              : undefined,
        }}
        size="sm"
        align="end"
        popupMinWidth={220}
        label={t("Activity and delivery period")}
        value={period}
        onChange={onPeriod}
        options={periodOptions}
      />
    </div>
  );
}

function OverviewProjectFilter({
  projects,
  projectId,
  onProject,
}: {
  projects: Project[];
  projectId: string;
  onProject: (id: string) => void;
}) {
  const anchor = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [position, setPosition] = useState<{ x: number; y: number } | null>(
    null,
  );
  const label = t("Project");
  const all = t("All projects");
  const selected = projects.find((project) => project.id === projectId);
  const choose = (id: string) => {
    setPosition(null);
    onProject(id);
    trigger.current?.focus();
  };

  return (
    <FilterPill
      ref={anchor}
      className="overview-project-filter"
      label={label}
      open={position !== null}
      onClear={selected ? () => choose("") : undefined}
    >
      <button
        ref={trigger}
        type="button"
        className="filter-pick-button"
        aria-haspopup="menu"
        aria-expanded={position !== null}
        aria-label={label}
        onClick={() => {
          if (position) {
            setPosition(null);
            return;
          }
          const bounds = anchor.current?.getBoundingClientRect();
          if (bounds) setPosition({ x: bounds.right, y: bounds.bottom + 6 });
        }}
      >
        {selected && <ProjectMark project={selected} plain />}
        <span className="truncate">{selected?.name ?? all}</span>
        {!selected && <Icon name="chevronDown" size={11} />}
      </button>
      {position && (
        <ContextMenu
          {...position}
          anchor={anchor}
          align="end"
          className="topbar-popover overview-project-menu"
          fadeRows
          label={label}
          onClose={(restoreFocus) => {
            setPosition(null);
            if (restoreFocus) trigger.current?.focus();
          }}
          search={{ label: t("Find project…"), empty: () => t("No results.") }}
          items={[
            {
              id: "all",
              label: all,
              checked: !selected,
              leading: <Icon name="layoutGrid" size={14} />,
              onSelect: () => choose(""),
            },
            ...projects.map((project) => ({
              id: project.id,
              label: project.name,
              checked: project.id === projectId,
              leading: <ProjectMark project={project} plain />,
              onSelect: () => choose(project.id),
            })),
          ]}
        />
      )}
    </FilterPill>
  );
}

type Details =
  | { kind: "activity"; day?: number }
  | { kind: "open"; status?: OpenStatus; projectId?: string }
  | { kind: "project" | "goal"; id: string }
  | {
      kind:
        | "working"
        | "queue"
        | "delivered"
        | "goals"
        | "completedGoals"
        | "projects";
    };
type OpenStatus = Exclude<TaskStatus, "done">;
type StatusCounts = Partial<Record<OpenStatus, number>>;
interface Row {
  id: string;
  title: string;
  meta: string;
  project?: string;
  mark: { status: TaskStatus } | { icon: IconName };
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
      <span className="dashboard-row-copy">
        <strong className="truncate" data-tooltip={row.title}>
          {row.title}
        </strong>
        <small className="dashboard-row-meta">
          {"status" in row.mark ? (
            <StatusIcon status={row.mark.status} size={12} />
          ) : (
            <Icon name={row.mark.icon} size={12} />
          )}
          <span>
            <span
              style={
                "status" in row.mark
                  ? { color: `var(--s-${row.mark.status})` }
                  : undefined
              }
            >
              {row.meta}
            </span>
            {row.project && ` · ${row.project}`}
          </span>
        </small>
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
  const [retrying, setRetrying] = useState(false);
  const [detailStack, setDetailStack] = useState<Details[]>([]);
  const [limit, setLimit] = useState(listPage);
  const details = detailStack.at(-1);
  const bounds = overviewDays(today, Number(period));
  const first = bounds[0];
  const end = bounds[bounds.length - 1];
  const since = overviewDays(today, maxOverviewDays)[0];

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
        setRetrying(false);
      },
      (error) => {
        if (!live) return;
        setFailure(errorMessage(error));
        setRetrying(false);
      },
    );
    return () => {
      live = false;
    };
  }, [since, revision, retry]);

  const scopedProjects = useMemo(
    () =>
      projectId
        ? projects.filter((project) => project.id === projectId)
        : projects,
    [projectId, projects],
  );
  const projectById = useMemo(
    () => new Map(projects.map((project) => [project.id, project])),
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
  const recentProjects = useMemo(
    () => recentOverviewProjects(scopedProjects, scopedTasks, scopedGoals),
    [scopedProjects, scopedTasks, scopedGoals],
  );
  const activity = useMemo(
    () =>
      events
        ? overviewActivity(events, scopedTasks, scopedGoals, first, end)
        : [],
    [events, scopedTasks, scopedGoals, first, end],
  );
  const days = useMemo(() => {
    const boundaries = overviewDays(today, Number(period));
    let next = activity.length - 1;
    return boundaries.slice(0, -1).map((start, index) => {
      const firstEntry = next;
      while (next >= 0 && activity[next].at < boundaries[index + 1]) next--;
      return { start, count: firstEntry - next };
    });
  }, [today, period, activity]);
  // Align a partial first row with the full rows below it.
  const firstDayColumn = (7 - (days.length % 7)) % 7;
  const firstWideColumn =
    (wideCalendarColumns - (days.length % wideCalendarColumns)) %
    wideCalendarColumns;
  const peak = days.reduce((best, day) =>
    day.count > best.count ? day : best,
  );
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

  const projectCounts = new Map<string, StatusCounts>();
  const openCounts: StatusCounts = {};
  const progress = new Map<string, { total: number; done: number }>();
  for (const task of scopedTasks) {
    if (task.status !== "done") {
      const counts = projectCounts.get(task.projectId) ?? {};
      counts[task.status] = (counts[task.status] ?? 0) + 1;
      projectCounts.set(task.projectId, counts);
      openCounts[task.status] = (openCounts[task.status] ?? 0) + 1;
    }
    if (task.goalId) {
      const count = progress.get(task.goalId) ?? { total: 0, done: 0 };
      count.total++;
      if (task.status === "done") count.done++;
      progress.set(task.goalId, count);
    }
  }
  const deliveriesByProject = new Map<string, number>();
  for (const task of delivered) {
    deliveriesByProject.set(
      task.projectId,
      (deliveriesByProject.get(task.projectId) ?? 0) + 1,
    );
  }
  const activeGoalsByProject = new Map<string, number>();
  for (const goal of activeGoals) {
    activeGoalsByProject.set(
      goal.projectId,
      (activeGoalsByProject.get(goal.projectId) ?? 0) + 1,
    );
  }
  const projectsWithTasks = new Set(scopedTasks.map((task) => task.projectId));

  const open = (value: Details) => {
    setLimit(listPage);
    setDetailStack((stack) => [...stack, value]);
  };
  const close = () => setDetailStack([]);
  const withProject = (id: string, label: string) =>
    [label, projectById.get(id)?.name].filter(Boolean).join(" · ");
  const taskRow = (task: Task): Row => ({
    id: task.id,
    title: task.title,
    meta: statusTitle[task.status],
    project: projectById.get(task.projectId)?.name,
    mark: { status: task.status },
    time: task.status === "done" ? deliveredAt(task) : undefined,
    open: () => onOpenTask(task),
  });
  const goalRow = (goal: Goal): Row => ({
    id: goal.id,
    title: goal.name,
    mark: { icon: "target" },
    meta: withProject(
      goal.projectId,
      goal.targetDate ? goalDay(goal.targetDate) : "",
    ),
    time: goal.completedAt ?? undefined,
    open: () => open({ kind: "goal", id: goal.id }),
  });
  const activityRow = (entry: OverviewActivity): Row => {
    if ("goal" in entry)
      return {
        ...goalRow(entry.goal),
        id: entry.id,
        time: entry.at,
        meta: withProject(entry.goal.projectId, t("Goal completed")),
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
      meta: label,
      mark: { status: "status" in entry ? entry.status : entry.task.status },
    };
  };

  let detailTitle = "";
  let groups: Group[] = [];
  let openDestination: (() => void) | undefined;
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
      case "open": {
        const { status, projectId: project } = details;
        const items = project
          ? openTasks.filter((task) => task.projectId === project)
          : openTasks;
        detailTitle = status ? statusTitle[status] : t("Open tasks");
        if (project) detailTitle = withProject(project, detailTitle);
        groups = status
          ? [
              {
                rows: items
                  .filter((task) => task.status === status)
                  .map(taskRow),
              },
            ]
          : openStatuses.map((key) => ({
              title: statusTitle[key],
              rows: items.filter((task) => task.status === key).map(taskRow),
            }));
        break;
      }
      case "delivered":
        detailTitle = t("Tasks delivered");
        groups = [{ rows: delivered.map(taskRow) }];
        break;
      case "completedGoals":
        detailTitle = t("Goals completed");
        groups = [{ rows: completedGoals.map(goalRow) }];
        break;
      case "goals":
        detailTitle = t("Active goals");
        groups = [{ rows: activeGoals.map(goalRow) }];
        break;
      case "projects":
        detailTitle = t("Projects");
        groups = [
          {
            rows: scopedProjects.map((project) => ({
              id: project.id,
              title: project.name,
              meta: t("{0} open", [
                countOpen(projectCounts.get(project.id) ?? {}),
              ]),
              mark: { icon: "folder" },
              open: () => open({ kind: "project", id: project.id }),
            })),
          },
        ];
        break;
      case "project": {
        const id = details.id;
        detailTitle = projectById.get(id)?.name ?? t("Project");
        openDestination = () => {
          close();
          onOpenProject(id);
        };
        groups = [
          {
            title: t("Active goals"),
            rows: activeGoals
              .filter((goal) => goal.projectId === id)
              .map(goalRow),
          },
          {
            title: t("Open tasks"),
            rows: openTasks
              .filter((task) => task.projectId === id)
              .map(taskRow),
          },
          {
            title: t("Tasks delivered"),
            rows: delivered
              .filter((task) => task.projectId === id)
              .map(taskRow),
          },
        ];
        break;
      }
      case "goal": {
        const goal = scopedGoals.find((item) => item.id === details.id);
        detailTitle = goal?.name ?? t("Goals");
        if (goal) {
          openDestination = () => {
            close();
            onOpenGoal(goal);
          };
          const { done, total } = progress.get(goal.id) ?? {
            done: 0,
            total: 0,
          };
          groups = [
            {
              title: t("{0} of {1} tasks delivered", [done, total]),
              rows: scopedTasks
                .filter((task) => task.goalId === goal.id)
                .map(taskRow),
            },
          ];
        }
        break;
      }
    }
  }
  const groupCount = groups.reduce((sum, group) => sum + group.rows.length, 0);
  let remaining = limit;
  const current = working[0];
  const next = queue[0];
  const loadingActivity = events === null && !failure;
  const graphScope = `${projectId}/${period}`;
  const activeDays = days.filter(({ count }) => count > 0).length;
  const calendarRollWaves = Math.min(6, activeDays);
  let calendarRollOrder = 0;

  const activityPanel = (
    <section
      className="dashboard-panel dashboard-activity"
      aria-labelledby="overview-activity"
      data-loading={loadingActivity || undefined}
    >
      <header className="dashboard-heading">
        <h2 id="overview-activity">{t("Recent activity")}</h2>
        <button
          type="button"
          className="button small ghost dashboard-activity-action"
          disabled={!events || Boolean(failure)}
          onClick={() => open({ kind: "activity" })}
        >
          {t("View activity")} <Icon name="chevronRight" size={12} />
          {loadingActivity && <SkeletonLine width="calc(100% - 20px)" />}
        </button>
      </header>
      {failure && (
        <div className="dashboard-activity-body">
          <LoadError
            title={t("Couldn't load recent activity")}
            detail={failure}
            retrying={retrying}
            onRetry={() => {
              setRetrying(true);
              setRetry((value) => value + 1);
            }}
          />
        </div>
      )}
      {loadingActivity && (
        <span className="sr-only" role="status">
          {t("Loading…")}
        </span>
      )}
      {!failure && (events || loadingActivity) && (
        <div className="dashboard-activity-body">
          <div
            className="dashboard-activity-figure"
            data-extended-calendar={Number(period) >= 30 || undefined}
            aria-hidden={loadingActivity || undefined}
          >
            <div className="dashboard-total">
              <strong
                style={
                  {
                    "--activity-total-width":
                      (loadingActivity ? 2 : String(activity.length).length) *
                      0.75,
                  } as CSSProperties
                }
              >
                {loadingActivity ? (
                  <span className="dashboard-total-skeleton">
                    <SkeletonLine width="2ch" />
                  </span>
                ) : (
                  <DashboardCount value={activity.length} />
                )}
              </strong>
              <div className="dashboard-total-copy">
                <small>{t("Changes in the period")}</small>
                {loadingActivity ? (
                  <p className="dashboard-peak">
                    <SkeletonLine width="min(100%, 8em)" />
                  </p>
                ) : peak.count > 0 ? (
                  <p className="dashboard-peak">
                    {t("Peak: {0} on {1}", [
                      peak.count,
                      shortDay.format(date(peak.start)),
                    ])}
                  </p>
                ) : null}
              </div>
            </div>
            <div
              className="dashboard-calendar"
              role="group"
              aria-label={t("Daily activity")}
            >
              <span className="dashboard-weekday" />
              {days.slice(-7).map(({ start }) => (
                <small className="dashboard-weekday" key={start}>
                  {weekday.format(date(start))}
                </small>
              ))}
              {days.map(({ start, count }, index) => {
                // Keep the intervals visible even when many days have activity.
                const rollWave =
                  1 +
                  Math.floor(
                    (calendarRollOrder * calendarRollWaves) /
                      Math.max(1, activeDays),
                  );
                if (count > 0) calendarRollOrder++;
                const isToday = index === days.length - 1;
                const day = shortDay.format(date(start));
                const label = t(
                  count === 1 ? "{0} · 1 change" : "{0} · {1} changes",
                  [fullDay.format(date(start)), count],
                );
                return (
                  <CalendarDay
                    key={start}
                    label={label}
                    day={day}
                    isToday={isToday}
                    index={index}
                    firstDayColumn={firstDayColumn}
                    firstWideColumn={firstWideColumn}
                    count={count}
                    rollOrder={rollWave}
                    peak={peak.count}
                    loading={loadingActivity}
                    selected={
                      details?.kind === "activity" && details.day === start
                    }
                    onOpen={() => open({ kind: "activity", day: start })}
                  />
                );
              })}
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
          </div>
          {events && activity.length === 0 && (
            <p className="dashboard-empty">{t("No changes in this period.")}</p>
          )}
        </div>
      )}
    </section>
  );
  const agentPanel = (
    <section
      className="dashboard-panel dashboard-agent"
      aria-labelledby="overview-agent"
    >
      <header className="dashboard-heading">
        <div className="dashboard-heading-title">
          <h2 id="overview-agent">{t("With the agent")}</h2>
          <AgentPreview tasks={openTasks} />
        </div>
      </header>
      <AgentMeter
        key={graphScope}
        working={working.length}
        queued={queue.length}
      />
      <div className="dashboard-agent-counts">
        <button
          type="button"
          className="button small ghost"
          onClick={() => open({ kind: "working" })}
        >
          <strong>
            <DashboardCount value={working.length} />
          </strong>{" "}
          {t("in progress|overview")} <Icon name="chevronRight" size={12} />
        </button>
        <button
          type="button"
          className="button small ghost"
          onClick={() => open({ kind: "queue" })}
        >
          <strong>
            <DashboardCount value={queue.length} />
          </strong>{" "}
          {t("in queue")} <Icon name="chevronRight" size={12} />
        </button>
      </div>
      {current || next ? (
        <ol className="dashboard-agent-steps" role="list">
          {[
            { task: current, active: true },
            { task: next, active: false },
          ].map(
            ({ task, active }) =>
              task && (
                <li key={task.id} data-active={active || undefined}>
                  <span className="dashboard-agent-step-icon">
                    <Icon name={active ? "circleDot" : "clock"} size={16} />
                  </span>
                  <button
                    type="button"
                    className="dashboard-row dashboard-agent-step"
                    data-tooltip={
                      active
                        ? t("Last update {0}", [dateTime(task.updatedAt)])
                        : undefined
                    }
                    onClick={() => onOpenTask(task)}
                  >
                    <small className="dashboard-agent-step-label">
                      {t(active ? "Now" : "Up next")}
                    </small>
                    <strong>{task.title}</strong>
                    <small>{projectById.get(task.projectId)?.name}</small>
                  </button>
                </li>
              ),
          )}
        </ol>
      ) : (
        <p className="dashboard-empty">{t("The agent has no task.")}</p>
      )}
    </section>
  );

  return (
    <div className="page scroll">
      <div
        className="page-inner wide overview-dashboard"
        style={dashboardRevealStyle}
      >
        <section
          className="dashboard-metrics"
          aria-label={t("Workspace summary")}
        >
          <div className="dashboard-stat">
            <Metric
              value={scopedProjects.length}
              title={t("Projects")}
              onOpen={() => open({ kind: "projects" })}
            />
          </div>
          <div
            className="dashboard-stat dashboard-stat-open"
            style={dashboardMotionOrder(1)}
          >
            <Metric
              value={openTasks.length}
              title={t("Open tasks")}
              tone="var(--accent)"
              onOpen={() => open({ kind: "open" })}
            />
            <div className="dashboard-status-summary">
              <StatusStrip key={graphScope} counts={openCounts} />
              <div
                className="dashboard-statuses"
                style={{
                  gridTemplateColumns: openStatuses
                    .map(
                      (status) =>
                        `minmax(max-content, ${openCounts[status] ?? 0}fr)`,
                    )
                    .join(" "),
                }}
              >
                {openStatuses.map((status) => {
                  const count = openCounts[status] ?? 0;
                  const label = statusTitle[status] + ": " + count;
                  return (
                    <button
                      type="button"
                      key={status}
                      className="dashboard-chip"
                      aria-label={label}
                      data-tooltip={label}
                      onClick={() => open({ kind: "open", status })}
                    >
                      <StatusIcon status={status} />
                      <strong>
                        <RollingCount value={count} animateOnMount />
                      </strong>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
          <div
            className="dashboard-stat dashboard-stat-completed"
            style={dashboardMotionOrder(2)}
          >
            <Metric
              value={delivered.length}
              title={t("Tasks delivered")}
              tone="var(--success)"
              onOpen={() => open({ kind: "delivered" })}
            />
          </div>
          <div
            className="dashboard-stat dashboard-stat-completed"
            style={dashboardMotionOrder(3)}
          >
            <Metric
              value={completedGoals.length}
              title={t("Goals completed")}
              tone="var(--success)"
              onOpen={() => open({ kind: "completedGoals" })}
            />
          </div>
          <div className="dashboard-stat" style={dashboardMotionOrder(4)}>
            <Metric
              value={activeGoals.length}
              title={t("Active goals")}
              note={t(
                activeProjectCount === 1
                  ? "Across 1 project"
                  : "Across {0} projects",
                [activeProjectCount],
              )}
              onOpen={() => open({ kind: "goals" })}
            />
          </div>
        </section>
        <div className="dashboard-grid dashboard-work">
          <section
            className="dashboard-panel"
            aria-labelledby="overview-projects"
          >
            <header className="dashboard-heading">
              <h2 id="overview-projects">{t("Projects")}</h2>
              {recentProjects.length < scopedProjects.length && (
                <button
                  type="button"
                  className="button small ghost"
                  onClick={() => open({ kind: "projects" })}
                >
                  {t("View all projects")}{" "}
                  <Icon name="chevronRight" size={12} />
                </button>
              )}
            </header>
            <p className="dashboard-subtitle">{t("Open tasks by status")}</p>
            <div className="dashboard-projects">
              {recentProjects.map((project, index) => {
                const counts = projectCounts.get(project.id) ?? {};
                const total = countOpen(counts);
                const deliveryCount = deliveriesByProject.get(project.id) ?? 0;
                const goalCount = activeGoalsByProject.get(project.id) ?? 0;
                return (
                  <div
                    className="dashboard-project"
                    key={project.id}
                    style={dashboardMotionOrder(index)}
                  >
                    <button
                      type="button"
                      className="dashboard-project-name"
                      onClick={() => open({ kind: "project", id: project.id })}
                    >
                      <ProjectMark project={project} plain />
                      <span className="dashboard-row-copy">
                        <strong
                          className="truncate"
                          data-tooltip={project.name}
                        >
                          {project.name}
                        </strong>
                        <small>
                          {t(
                            deliveryCount === 1
                              ? "1 delivery"
                              : "{0} deliveries|overview",
                            [deliveryCount],
                          )}
                          {" · "}
                          {t(
                            goalCount === 1
                              ? "1 active goal"
                              : "{0} active goals",
                            [goalCount],
                          )}
                        </small>
                      </span>
                    </button>
                    {total ? (
                      <StatusStrip
                        key={graphScope}
                        counts={counts}
                        onStatus={(status) =>
                          open({ kind: "open", status, projectId: project.id })
                        }
                      />
                    ) : (
                      <span
                        className="dashboard-strip"
                        role="img"
                        aria-label={t(
                          projectsWithTasks.has(project.id)
                            ? "No open tasks"
                            : "Empty project",
                        )}
                      />
                    )}
                    <small className="dashboard-project-total">
                      {openCountPrefix}
                      <DashboardCount value={total} />
                      {openCountSuffix}
                    </small>
                  </div>
                );
              })}
            </div>
          </section>
          <section
            className="dashboard-panel dashboard-goals"
            aria-labelledby="overview-goals"
          >
            <header className="dashboard-heading">
              <div className="dashboard-heading-title">
                <h2 id="overview-goals">{t("Active goals")}</h2>
                <small className="dashboard-section-count">
                  {activeGoals.length}
                </small>
              </div>
              <button
                type="button"
                className="button small ghost"
                onClick={() => open({ kind: "goals" })}
              >
                {t("View all goals")} <Icon name="chevronRight" size={12} />
              </button>
            </header>
            {activeGoals.length === 0 && (
              <p className="dashboard-empty">{t("No active goals.")}</p>
            )}
            {activeGoals.slice(0, 6).map((goal, index) => {
              const { total, done } = progress.get(goal.id) ?? {
                total: 0,
                done: 0,
              };
              return (
                <button
                  type="button"
                  key={goal.id}
                  className="dashboard-goal"
                  style={dashboardMotionOrder(index)}
                  onClick={() => open({ kind: "goal", id: goal.id })}
                >
                  <span className="dashboard-row-copy">
                    <span className="dashboard-goal-title">
                      <Icon name="target" size={14} />
                      <strong className="truncate" data-tooltip={goal.name}>
                        {goal.name}
                      </strong>
                    </span>
                    <small>{goalRow(goal).meta}</small>
                  </span>
                  <span className="dashboard-goal-progress">
                    <span className="sr-only">
                      {t("{0} of {1} tasks delivered", [done, total])}
                    </span>
                    <span aria-hidden="true">
                      {t("{0} of {1}", [done, total])}
                    </span>
                    <span className="dashboard-progress" key={graphScope}>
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
        <div className="dashboard-grid dashboard-activity-agent">
          {activityPanel}
          {agentPanel}
        </div>
        {details && (
          <Modal
            title={detailTitle}
            onClose={close}
            className="dashboard-drawer"
            headerActions={
              <>
                {detailStack.length > 1 && (
                  <button
                    type="button"
                    className="button small ghost"
                    onClick={() => {
                      setLimit(listPage);
                      setDetailStack((stack) => stack.slice(0, -1));
                    }}
                  >
                    {t("Back")}
                  </button>
                )}
                {openDestination && (
                  <button
                    type="button"
                    className="button small ghost"
                    onClick={openDestination}
                  >
                    {t(
                      details.kind === "project" ? "Open project" : "Open goal",
                    )}
                    <Icon name="chevronRight" size={12} />
                  </button>
                )}
              </>
            }
          >
            <div
              className="modal-body dashboard-modal-body"
              key={detailStack.length + detailTitle}
              ref={attachScrollFade}
            >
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

function countOpen(counts: StatusCounts) {
  return openStatuses.reduce((sum, status) => sum + (counts[status] ?? 0), 0);
}

function StatusStrip({
  counts,
  onStatus,
}: {
  counts: StatusCounts;
  onStatus?: (status: OpenStatus) => void;
}) {
  const total = countOpen(counts) || 1;
  let offset = 0;
  return (
    <div className="dashboard-strip" aria-hidden={onStatus ? undefined : true}>
      <span className="dashboard-strip-fill">
        {openStatuses.map((status) => {
          const count = counts[status] ?? 0;
          const start = offset;
          offset += count;
          const style = {
            "--start": (start / total) * 100 + "%",
            "--end": (offset / total) * 100 + "%",
            background: statusTone[status],
          } as CSSProperties;
          const label = statusTitle[status] + ": " + count;
          return (
            <span key={status} style={style}>
              {onStatus && count > 0 && (
                <button
                  type="button"
                  data-tooltip={label}
                  aria-label={label}
                  onClick={() => onStatus(status)}
                />
              )}
            </span>
          );
        })}
      </span>
    </div>
  );
}

function CalendarDay({
  day,
  isToday,
  count,
  rollOrder,
  index,
  firstDayColumn,
  firstWideColumn,
  peak,
  loading,
  selected,
  label,
  onOpen,
}: {
  day: string;
  isToday: boolean;
  count: number;
  rollOrder: number;
  index: number;
  firstDayColumn: number;
  firstWideColumn: number;
  peak: number;
  loading: boolean;
  selected: boolean;
  label: string;
  onOpen: () => void;
}) {
  const column = (index + firstDayColumn) % 7;
  const wideIndex = index + firstWideColumn;
  const wideColumn = wideIndex % wideCalendarColumns;
  const tenDayColumn = index % 10;
  const weekStart = index === 0 || column === 0;
  const wideRowStart = index === 0 || wideColumn === 0;
  const tenDayStart = tenDayColumn === 0;
  const level = count === 0 ? 0 : Math.ceil((count / peak) * 4);
  const style = {
    "--week-column": column + 2,
    "--wide-column": wideColumn + 1,
    "--wide-row": Math.floor(wideIndex / wideCalendarColumns) + 1,
    "--ten-day-column": tenDayColumn + 1,
    "--ten-day-row": Math.floor(index / 10) + 1,
    "--tile-digits": String(count).length,
    "--calendar-entry-delay": `${Math.floor(index / 5) * 12}ms`,
    ...dashboardMotionOrder(rollOrder),
  } as CSSProperties;
  return (
    <>
      {(weekStart || wideRowStart || tenDayStart) && (
        <small
          className="dashboard-week"
          data-week-start={weekStart}
          data-wide-row-start={wideRowStart}
          data-ten-day-start={tenDayStart}
          style={style}
        >
          {day}
        </small>
      )}
      <button
        type="button"
        className="dashboard-tile"
        data-level={loading ? 0 : level}
        style={style}
        disabled={loading}
        data-tooltip={loading ? undefined : label}
        aria-label={loading ? undefined : label}
        aria-current={!loading && isToday ? "date" : undefined}
        aria-pressed={selected}
        onClick={onOpen}
      >
        {!loading && <RollingCount value={count} animateOnMount centered />}
      </button>
    </>
  );
}

function AgentPreview({ tasks }: { tasks: Task[] }) {
  const profiles = useAgentProfiles();
  const assigned = new Set(
    tasks
      .filter(
        (task) =>
          task.assignee === "agent" &&
          (task.status === "inProgress" || task.status === "todo"),
      )
      .map((task) => task.agentProfileId),
  );
  const preview = [...profiles.values()]
    .filter((profile) => !profile.deleted)
    .sort(
      (a, b) =>
        Number(assigned.has(b.id)) - Number(assigned.has(a.id)) ||
        Number(b.presence !== "offline") - Number(a.presence !== "offline") ||
        b.activeAt - a.activeAt,
    )
    .slice(0, 7);

  if (!preview.length) return null;

  return (
    <div
      className="dashboard-agent-preview"
      role="group"
      aria-label={t("Agents")}
    >
      {preview.map((profile) => {
        const label =
          profile.displayName + " · " + presenceTitle[profile.presence];
        return (
          <span
            key={profile.id}
            className="dashboard-agent-avatar"
            role="img"
            tabIndex={0}
            aria-label={label}
            data-tooltip={label}
          >
            <AgentBot
              shape={profile.shape}
              eyes={profile.eyes}
              color={agentColor(profile)}
              size={16}
            />
          </span>
        );
      })}
    </div>
  );
}

function AgentMeter({ working, queued }: { working: number; queued: number }) {
  const total = working + queued;
  const segments = Math.min(24, total);
  const active =
    total > 24 && working && queued
      ? Math.max(1, Math.min(23, Math.round((working / total) * segments)))
      : Math.min(working, segments);
  const fillStep = Math.min(48, 288 / Math.max(1, active - 1));
  return (
    <div className="dashboard-meter" aria-hidden="true">
      {Array.from({ length: 24 }, (_, index) => (
        <i
          className={index < active ? "active" : ""}
          key={index}
          style={
            {
              "--segment-fill-delay": `${Math.round(index * fillStep)}ms`,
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
  note?: string;
  tone?: string;
  onOpen: () => void;
}) {
  return (
    <button type="button" className="dashboard-metric" onClick={onOpen}>
      <strong style={{ color: tone }}>
        <DashboardCount value={value} />
      </strong>
      <span>
        <b>{title}</b>
        {note && <small>{note}</small>}
      </span>
      <Icon name="chevronRight" size={12} />
    </button>
  );
}
