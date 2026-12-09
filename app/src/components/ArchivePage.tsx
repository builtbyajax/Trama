import { useLayoutEffect, useRef } from "react";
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
import { SkeletonRows } from "./Loading";
import { ProjectMark } from "./ProjectMark";
import { menuRequest, type MenuRequest } from "./TaskMenu";
import { locale, t } from "../lib/i18n";
import { Segmented } from "./Segmented";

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
  /** Grouped by goal: the goal, or none for the tasks without one. */
  goal?: Goal;
  tasks: Task[];
}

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
 * The done tasks the view finds, newest first, in groups: by goal, the goals with the latest work
 * first and the tasks without one at the end; by month, the latest month first; by project, the
 * project with the latest work first, by goal inside. Only the project grouping has more than one
 * section.
 */
export function archiveSections(
  tasks: Task[],
  goals: Goal[],
  view: ArchiveView,
): ArchiveSection[] {
  const needle = fold(view.query.trim());
  const found = tasks
    .filter(
      (task) =>
        task.status === "done" &&
        (view.projectId === null || task.projectId === view.projectId) &&
        (!needle ||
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
    )
    .sort((a, b) => doneAt(b) - doneAt(a));
  if (view.group !== "project")
    return [{ projectId: null, groups: grouped(found, goals, view.group) }];
  const projects = new Map<string, Task[]>();
  for (const task of found)
    projects.set(task.projectId, [
      ...(projects.get(task.projectId) ?? []),
      task,
    ]);
  return [...projects].map(([projectId, own]) => ({
    projectId,
    groups: grouped(own, goals, "goal"),
  }));
}

function grouped(
  found: Task[],
  goals: Goal[],
  by: "goal" | "month",
): ArchiveGroup[] {
  const thisYear = new Date().getFullYear();
  const groups = new Map<string, ArchiveGroup>();
  for (const task of found) {
    let group: Omit<ArchiveGroup, "tasks">;
    if (by === "month") {
      const date = new Date(doneAt(task) * 1000);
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
      const goal = goals.find((g) => g.id === task.goalId);
      group = goal
        ? { key: goal.id, label: goal.name, goal }
        : { key: "", label: t("No goal") };
    }
    const existing = groups.get(group.key);
    if (existing) existing.tasks.push(task);
    else groups.set(group.key, { ...group, tasks: [task] });
  }
  const list = [...groups.values()];
  if (by === "goal") list.sort((a, b) => +!a.goal - +!b.goal);
  return list;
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
  onMenu?: (request: MenuRequest) => void;
}) {
  const searchInput = useRef<HTMLInputElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const search = useSearchTransition(view.query.trim());
  const archived = tasks.filter((task) => task.status === "done");
  const withArchive = projects.filter((p) =>
    archived.some((task) => task.projectId === p.id),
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
    const staggerMs = 60;
    const cancelReveal = animatePageReveal(visibleBlocks, staggerMs, Infinity);
    const backgrounds: Animation[] = [];
    visibleBlocks.forEach((block, index) => {
      if (!block.matches(".archive-project-head") || !block.parentElement)
        return;
      backgrounds.push(
        block.parentElement.animate(
          [
            { backgroundColor: "transparent" },
            { backgroundColor: "var(--card)" },
          ],
          {
            delay: index * staggerMs,
            duration: 360,
            easing: "ease-out",
            fill: "backwards",
          },
        ),
      );
    });
    return () => {
      cancelReveal?.();
      backgrounds.forEach((animation) => animation.cancel());
    };
  }, [grouping, projectId]);
  const sections = archiveSections(tasks, goals, {
    ...current,
    query: search.displayedQuery,
  });
  const projectOf = (id: string) => projects.find((p) => p.id === id);
  /** Inside a project's box the rows leave out the project they all share. */
  const group = (
    { key, label, goal, tasks: groupTasks }: ArchiveGroup,
    inBox: boolean,
  ) => (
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
              <span className="truncate">{label}</span>
            </button>
            <GoalState goal={goal} tasks={tasks} />
          </>
        ) : (
          <>
            <span className="truncate">{label}</span>
            <span className="archive-group-meta">
              {count(groupTasks.length)}
            </span>
          </>
        )}
      </h3>
      <ul className="rows">
        {groupTasks.map((task) => {
          const project = projectOf(task.projectId);
          return (
            <li
              key={task.id}
              className={`archive-row ${selectedId === task.id || menuId === task.id ? "selected" : ""}`}
            >
              <button
                type="button"
                className="row-button"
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
                <span className="row-text">
                  <span className="row-title truncate">{task.title}</span>
                  <span className="row-sub archive-refs">
                    {!inBox && project && (
                      <span className="archive-ref">
                        <ProjectMark project={project} plain />
                        <span className="truncate">{project.name}</span>
                      </span>
                    )}
                    <span className="archive-ref">
                      <Icon name={categoryIcon(task.category)} size={12} />
                      <span className="truncate">{task.category}</span>
                    </span>
                    {task.repositoryBranch ? (
                      <span className="archive-ref">
                        <Icon name="branch" size={11} />
                        <code className="truncate">
                          {task.repositoryBranch}
                        </code>
                      </span>
                    ) : (
                      task.commitHash && (
                        <span className="archive-ref">
                          <Icon name="commit" size={11} />
                          <code>{task.commitHash.slice(0, 7)}</code>
                        </span>
                      )
                    )}
                    {task.pullRequestNumber !== null && (
                      <span className="archive-ref">
                        <Icon name="pullRequest" size={12} />
                        <span>
                          {t("PR")} {task.pullRequestNumber}
                        </span>
                      </span>
                    )}
                  </span>
                </span>
                <span className="row-sub">{doneLabel(doneAt(task))}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
  const noResults = sections.length === 0 || sections[0].groups.length === 0;
  return (
    <div className="page scroll archive-page">
      <div className="page-inner wide">
        {archived.length === 0 ? (
          <div className="empty-state">
            <Icon name="archive" size={22} />
            <strong>{t("Nothing in the Archive yet")}</strong>
            <p>{t("Tasks you conclude leave the board and land here.")}</p>
          </div>
        ) : (
          <>
            <div className="page-filter-bar archive-tools">
              <ClearableSearch
                className="archive-search"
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
                <SkeletonRows
                  className="search-skeleton"
                  label={t("Searching…")}
                  count={6}
                  detail
                />
              ) : noResults ? (
                search.displayedQuery ? (
                  <ResultsEmptyState
                    title={t("No tasks found")}
                    onClear={() => {
                      searchInput.current?.focus({ preventScroll: true });
                      onView({ query: "" });
                    }}
                  />
                ) : (
                  <ResultsEmptyState
                    icon="archive"
                    title={t("No archived tasks in this project.")}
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
                        <ProjectMark project={project} plain size="large" />
                        <span className="truncate">{project.name}</span>
                        <span className="archive-group-meta">
                          {count(total)}
                        </span>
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
