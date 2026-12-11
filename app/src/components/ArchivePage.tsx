import { useLayoutEffect, useRef, type ReactNode } from "react";
import { categoryIcon } from "../lib/categories";
import { animatePageReveal } from "../lib/pageReveal";
import { useSearchTransition } from "../hooks/useSearchTransition";
import {
  goalProgress,
  taskCountLabel as count,
  type Goal,
  type Project,
  type Task,
} from "../lib/types";
import { Icon } from "./Icon";
import { ClearableSearch } from "./ClearableSearch";
import { ArchiveProjectFilter } from "./ArchiveProjectFilter";
import { ResultsEmptyState } from "./ResultsEmptyState";
import { SkeletonLine } from "./Loading";
import { ProjectMark } from "./ProjectMark";
import { menuRequest, type MenuRequest } from "./TaskMenu";
import { locale, t } from "../lib/i18n";
import { Segmented } from "./Segmented";
import { Highlight } from "./notes/textSearch";

export type ArchiveGrouping = "goal" | "month" | "project";
/** What the Archive shows: a search, one project or all of them, and how rows are grouped. */
export interface ArchiveView {
  query: string;
  projectId: string | null;
  group: ArchiveGrouping;
}
export const defaultArchiveView: ArchiveView = {
  query: "",
  projectId: null,
  group: "goal",
};

interface ArchiveGroup {
  key: string;
  label: string;
  goal?: Goal;
  tasks: Task[];
  monthGoals?: Goal[];
}

type ArchiveEntry = Task | Goal;

/** When the task got to the Archive; older builds may not have recorded it. */
const doneAt = (task: Task) => task.archivedAt ?? task.updatedAt;
const capitalized = (text: string) =>
  text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);
const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase(locale);

/** Grouped by project, each project's tasks in a box of their own, grouped by goal inside. */
interface ArchiveSection {
  projectId: string | null;
  groups: ArchiveGroup[];
}

/**
 * Sort by completion before grouping. The first entry in each group sets its position.
 */
export function archiveSections(
  tasks: Task[],
  goals: Goal[],
  view: ArchiveView,
): ArchiveSection[] {
  const needle = fold(view.query.trim());
  const inProject = (entry: ArchiveEntry) =>
    view.projectId === null || entry.projectId === view.projectId;
  const goalsById = new Map(goals.map((goal) => [goal.id, goal]));
  const matchingGoalIds = new Set(
    needle
      ? goals
          .filter((goal) => fold(goal.name).includes(needle))
          .map((goal) => goal.id)
      : [],
  );
  const found = tasks.filter(
    (task) =>
      task.status === "done" &&
      inProject(task) &&
      (!needle ||
        (task.goalId !== null && matchingGoalIds.has(task.goalId)) ||
        fold(
          [
            task.title,
            task.details,
            task.category,
            task.repositoryBranch ?? "",
            task.commitHash ?? "",
            task.pullRequestNumber ? `PR ${task.pullRequestNumber}` : "",
          ].join("\n"),
        ).includes(needle)),
  );
  const representedGoals = new Set(found.map((task) => task.goalId));
  const entries: ArchiveEntry[] = [
    ...found,
    ...goals.filter(
      (goal) =>
        goal.completedAt !== null &&
        inProject(goal) &&
        (!needle || matchingGoalIds.has(goal.id)) &&
        (!representedGoals.has(goal.id) ||
          (view.group === "month" && Boolean(needle))),
    ),
  ];
  entries.sort((a, b) => archiveDate(b) - archiveDate(a));
  if (view.group !== "project")
    return [
      { projectId: null, groups: grouped(entries, goalsById, view.group) },
    ];
  const projects = new Map<string, ArchiveEntry[]>();
  for (const entry of entries) {
    const projectEntries = projects.get(entry.projectId);
    if (projectEntries) projectEntries.push(entry);
    else projects.set(entry.projectId, [entry]);
  }
  return [...projects].map(([projectId, own]) => ({
    projectId,
    groups: grouped(own, goalsById, "goal"),
  }));
}

const archiveDate = (entry: ArchiveEntry) =>
  "status" in entry ? doneAt(entry) : (entry.completedAt ?? entry.createdAt);

function grouped(
  entries: ArchiveEntry[],
  goals: ReadonlyMap<string, Goal>,
  by: "goal" | "month",
): ArchiveGroup[] {
  const thisYear = new Date().getFullYear();
  const groups = new Map<string, ArchiveGroup>();
  for (const entry of entries) {
    let group: Omit<ArchiveGroup, "tasks">;
    if (by === "month") {
      const date = new Date(archiveDate(entry) * 1000);
      group = {
        key: `${date.getFullYear()}-${date.getMonth()}`,
        label: capitalized(
          date.toLocaleDateString(locale, {
            month: "long",
            year: date.getFullYear() === thisYear ? undefined : "numeric",
          }),
        ),
      };
    } else {
      const goal = "status" in entry ? goals.get(entry.goalId ?? "") : entry;
      group = goal
        ? { key: goal.id, label: goal.name, goal }
        : { key: "", label: t("No goal") };
    }
    const current = groups.get(group.key) ?? { ...group, tasks: [] };
    if ("status" in entry) current.tasks.push(entry);
    else if (by === "month") (current.monthGoals ??= []).push(entry);
    groups.set(group.key, current);
  }
  return [...groups.values()];
}

/** "Concluída hoje", "Concluída ontem" or "Concluída em 23 de out.". */
function doneLabel(seconds: number) {
  const date = new Date(seconds * 1000);
  const days = Math.round(
    (new Date(new Date().toDateString()).getTime() -
      new Date(date.toDateString()).getTime()) /
      86_400_000,
  );
  if (days <= 0) return t("Done today");
  if (days === 1) return t("Done yesterday");
  return t("Done on {0}", [
    date.toLocaleDateString(locale, {
      day: "numeric",
      month: "short",
      year:
        date.getFullYear() === new Date().getFullYear() ? undefined : "numeric",
    }),
  ]);
}

/**
 * Every project's done tasks, off the board. Opening one shows the task and its delivery; moving
 * it out of Done puts it back on the board.
 */
export function ArchivePage({
  tasks,
  goals,
  projects,
  view,
  onView,
  selectedId,
  menuId,
  onOpen,
  onOpenGoal,
  onOpenProject,
  onMenu,
}: {
  tasks: Task[];
  goals: Goal[];
  projects: Project[];
  view: ArchiveView;
  onView: (patch: Partial<ArchiveView>) => void;
  selectedId?: string;
  menuId?: string | null;
  onOpen: (task: Task) => void;
  onOpenGoal: (goal: Goal) => void;
  onOpenProject: (id: string) => void;
  onMenu?: (request: MenuRequest) => void;
}) {
  const searchInput = useRef<HTMLInputElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const search = useSearchTransition(view.query.trim());
  const archivedProjects = new Set([
    ...tasks
      .filter((task) => task.status === "done")
      .map((task) => task.projectId),
    ...goals
      .filter((goal) => goal.completedAt !== null)
      .map((goal) => goal.projectId),
  ]);
  const withArchive = projects.filter((project) =>
    archivedProjects.has(project.id),
  );
  // A project that no longer has anything here stops filtering.
  const current = {
    ...view,
    projectId: withArchive.some((p) => p.id === view.projectId)
      ? view.projectId
      : null,
  };
  const { group: grouping, projectId } = current;
  const previousFilter = useRef({ grouping, projectId });
  useLayoutEffect(() => {
    const previous = previousFilter.current;
    previousFilter.current = { grouping, projectId };
    if (previous.grouping === grouping && previous.projectId === projectId)
      return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const blocks = results.current?.querySelectorAll(
      ".archive-project-head, .archive-group-head, .archive-row, .results-empty",
    );
    if (!blocks?.length) return;

    const visibleBlocks: Element[] = [];
    for (const block of blocks) {
      const { top, bottom } = block.getBoundingClientRect();
      if (top >= window.innerHeight) break;
      if (bottom > 0) visibleBlocks.push(block);
    }
    return animatePageReveal(visibleBlocks, 60, Infinity);
  }, [grouping, projectId]);
  const sections = archiveSections(tasks, goals, {
    ...current,
    query: search.displayedQuery,
  });
  const projectOf = (id: string) => projects.find((p) => p.id === id);
  const projectLink = (project: Project, large = false) => (
    <button
      type="button"
      className="archive-project-link"
      onClick={() => onOpenProject(project.id)}
    >
      <ProjectMark project={project} plain size={large ? "large" : undefined} />
      <span className="truncate">{project.name}</span>
    </button>
  );
  /** Show a shared project once in the heading or outer box. */
  const group = (
    { key, label, goal, tasks: groupTasks, monthGoals }: ArchiveGroup,
    insideProject: boolean,
  ) => {
    const goalProject =
      !insideProject && goal ? projectOf(goal.projectId) : undefined;
    return (
      <section key={key} className="archive-group" aria-label={label}>
        <h3 className="archive-group-head">
          {goal ? (
            <>
              <button
                type="button"
                className="archive-goal-link"
                onClick={() => onOpenGoal(goal)}
              >
                <Icon name="target" size={14} />
                <span className="truncate">
                  <Highlight text={label} query={search.displayedQuery} />
                </span>
              </button>
              {goalProject && (
                <span className="archive-group-meta archive-goal-project">
                  {projectLink(goalProject)}
                </span>
              )}
              <GoalState goal={goal} tasks={tasks} />
            </>
          ) : (
            <>
              <span className="truncate">{label}</span>
              {groupTasks.length > 0 && (
                <span className="archive-group-meta">
                  {count(groupTasks.length)}
                </span>
              )}
            </>
          )}
        </h3>
        <ul className="rows">
          {monthGoals?.map((completedGoal) => {
            const project = projectOf(completedGoal.projectId);
            return (
              <li key={`goal:${completedGoal.id}`} className="archive-row">
                <div className="row-button archive-entry">
                  <Icon name="target" size={14} />
                  <span className="row-text">
                    <button
                      type="button"
                      className="row-title archive-entry-link"
                      onClick={() => onOpenGoal(completedGoal)}
                    >
                      <span className="truncate">
                        <Highlight
                          text={completedGoal.name}
                          query={search.displayedQuery}
                        />
                      </span>
                    </button>
                    <span className="row-sub">
                      {project ? projectLink(project) : t("Goal")}
                    </span>
                  </span>
                  <span className="row-sub">
                    {doneLabel(archiveDate(completedGoal))}
                  </span>
                </div>
              </li>
            );
          })}
          {groupTasks.map((task) => {
            const project =
              insideProject || goalProject
                ? undefined
                : projectOf(task.projectId);
            return (
              <li
                key={task.id}
                className={`archive-row ${selectedId === task.id || menuId === task.id ? "selected" : ""}`}
              >
                <div className="row-button archive-entry">
                  <span className="row-text">
                    <button
                      type="button"
                      className="row-title archive-entry-link"
                      aria-haspopup={onMenu ? "menu" : undefined}
                      onClick={() => onOpen(task)}
                      onContextMenu={(event) => {
                        const request = onMenu && menuRequest(event, task);
                        if (request) onMenu(request);
                      }}
                      onKeyDown={(event) => {
                        const request = onMenu && menuRequest(event, task);
                        if (request) onMenu(request);
                      }}
                    >
                      <span className="truncate">
                        <Highlight
                          text={task.title}
                          query={search.displayedQuery}
                        />
                      </span>
                    </button>
                    <span className="row-sub archive-refs">
                      {project && projectLink(project)}
                      <span className="archive-ref">
                        <Icon name={categoryIcon(task.category)} size={12} />
                        <span className="truncate">
                          <Highlight
                            text={task.category}
                            query={search.displayedQuery}
                          />
                        </span>
                      </span>
                      {task.repositoryBranch ? (
                        <span className="archive-ref">
                          <Icon name="branch" size={11} />
                          <code className="truncate">
                            <Highlight
                              text={task.repositoryBranch}
                              query={search.displayedQuery}
                            />
                          </code>
                        </span>
                      ) : (
                        task.commitHash && (
                          <span className="archive-ref">
                            <Icon name="commit" size={11} />
                            <code>
                              <Highlight
                                text={task.commitHash.slice(0, 7)}
                                query={search.displayedQuery}
                              />
                            </code>
                          </span>
                        )
                      )}
                      {task.pullRequestNumber !== null && (
                        <span className="archive-ref">
                          <Icon name="pullRequest" size={12} />
                          <span>
                            <Highlight
                              text={`${t("PR")} ${task.pullRequestNumber}`}
                              query={search.displayedQuery}
                            />
                          </span>
                        </span>
                      )}
                    </span>
                  </span>
                  <span className="row-sub">{doneLabel(doneAt(task))}</span>
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    );
  };
  const noResults = sections.length === 0 || sections[0].groups.length === 0;
  return (
    <div className="page scroll archive-page">
      <div className="page-inner wide">
        {archivedProjects.size === 0 ? (
          <div className="empty-state">
            <Icon name="archive" size={22} />
            <strong>{t("Nothing in the Archive yet")}</strong>
            <p>{t("Completed tasks and goals appear here.")}</p>
          </div>
        ) : (
          <>
            <div className="page-filter-bar archive-tools">
              <ClearableSearch
                className="page-filter-search"
                inputRef={searchInput}
                aria-label={t("Search the Archive")}
                placeholder={t("Search the Archive")}
                autoComplete="off"
                spellCheck={false}
                value={view.query}
                onChange={(query) => onView({ query })}
              />
              <div className="page-filter-actions">
                {withArchive.length > 1 && (
                  <ArchiveProjectFilter
                    projects={withArchive}
                    value={current.projectId}
                    onChange={(projectId) => onView({ projectId })}
                  />
                )}
                <Segmented
                  size="small"
                  label={t("Group by")}
                  options={[
                    { value: "goal", label: t("Goal") },
                    { value: "month", label: t("Month") },
                    { value: "project", label: t("Project") },
                  ]}
                  value={view.group}
                  onChange={(group) => onView({ group })}
                />
              </div>
            </div>
            <div
              ref={results}
              className="archive-results"
              data-search-fading={search.fading || undefined}
              inert={search.fading}
            >
              {search.loading ? (
                <ArchiveSkeleton grouping={grouping} sections={sections} />
              ) : noResults ? (
                search.displayedQuery ? (
                  <ResultsEmptyState
                    title={t("No results")}
                    onClear={() => {
                      searchInput.current?.focus({ preventScroll: true });
                      onView({ query: "" });
                    }}
                  />
                ) : (
                  <ResultsEmptyState
                    icon="archive"
                    title={t("No archived tasks or goals in this project.")}
                  />
                )
              ) : (
                sections.map((section) => {
                  const project =
                    section.projectId !== null
                      ? projectOf(section.projectId)
                      : undefined;
                  if (!project)
                    return section.groups.map((g) => group(g, false));
                  const total = section.groups.reduce(
                    (sum, g) => sum + g.tasks.length,
                    0,
                  );
                  return (
                    <section
                      key={project.id}
                      className="archive-project"
                      aria-label={project.name}
                    >
                      <h2 className="archive-project-head">
                        {projectLink(project, true)}
                        {total > 0 && (
                          <span className="archive-group-meta">
                            {count(total)}
                          </span>
                        )}
                      </h2>
                      {section.groups.map((g) => group(g, true))}
                    </section>
                  );
                })
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function ArchiveSkeleton({
  grouping,
  sections,
}: {
  grouping: ArchiveGrouping;
  sections: ArchiveSection[];
}) {
  const byProject = grouping === "project";
  const sample = sections.filter((section) => section.groups.length > 0);
  const rowWidths = [52, 39, 57, 43, 49, 37];
  const loadingHeading = (width: string, withIcon = true) => (
    <span className="archive-loading-heading-item">
      {withIcon && <span className="skeleton-icon" />}
      <SkeletonLine width={width} />
    </span>
  );

  function placeholderGroup(key: string, rows: number, showProject: boolean) {
    return (
      <div key={key} className="archive-group" aria-hidden="true">
        <div
          className={`archive-group-head archive-loading-heading${grouping === "month" ? " archive-loading-month" : ""}`}
        >
          {loadingHeading(
            grouping === "month" ? "60px" : "80px",
            grouping !== "month",
          )}
          {showProject && loadingHeading("64px")}
        </div>
        <ul className="rows search-skeleton archive-loading-rows">
          {rowWidths.slice(0, rows).map((width) => (
            <li key={width} className="archive-row">
              <div className="row-button archive-loading-row">
                <span className="row-text">
                  <span className="row-title archive-loading-label">
                    <SkeletonLine width={`${width}%`} />
                  </span>
                  <span className="row-sub archive-loading-label">
                    <SkeletonLine width="32%" />
                  </span>
                </span>
                <span className="row-sub archive-loading-date">
                  <SkeletonLine width="100%" />
                </span>
              </div>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  function placeholderProject(key: string, children: ReactNode) {
    return (
      <div key={key} className="archive-project" aria-hidden="true">
        <div className="archive-project-head archive-loading-heading">
          {loadingHeading("104px")}
        </div>
        {children}
      </div>
    );
  }

  return (
    <>
      <span className="sr-only" role="status" aria-label={t("Searching…")} />
      {sample.length > 0
        ? sample.slice(0, 2).map((section) => {
            const groups = section.groups
              .slice(0, 3)
              .map(({ key, goal, tasks, monthGoals }) =>
                placeholderGroup(
                  key,
                  tasks.length + (monthGoals?.length ?? 0),
                  !byProject && Boolean(goal),
                ),
              );
            return section.projectId
              ? placeholderProject(section.projectId, groups)
              : groups;
          })
        : byProject
          ? placeholderProject(
              "placeholder",
              placeholderGroup("group", 6, false),
            )
          : placeholderGroup("group", 6, grouping === "goal")}
    </>
  );
}

/** A goal's share of tasks in the Archive, and whether the goal itself was concluded. */
function GoalState({ goal, tasks }: { goal: Goal; tasks: Task[] }) {
  const { total, done } = goalProgress(goal, tasks);
  return (
    <>
      <span
        className="archive-goal-bar"
        role="img"
        aria-label={t("{0} of {1} done", [done, total])}
      >
        <span style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
      </span>
      <span className="archive-group-meta">
        {goal.completedAt !== null
          ? t("Concluded on {0}, {1}", [
              new Date(goal.completedAt * 1000).toLocaleDateString(locale, {
                day: "numeric",
                month: "short",
              }),
              count(total),
            ])
          : t("In progress, {0} of {1} in the Archive", [done, total])}
      </span>
    </>
  );
}
