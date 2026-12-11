import { createPortal } from "react-dom";
import {
  useLayoutEffect,
  useMemo,
  useRef,
  type CSSProperties,
  type ReactNode,
} from "react";
import { useStoredState } from "../hooks/useStoredState";
import {
  agentColor,
  agentName,
  shortName,
  useAgentProfile,
  useAgentProfiles,
  useWorkState,
} from "../lib/agents";
import { areaGroups } from "../lib/areas";
import { stageName, taskStage } from "../lib/flow";
import { t } from "../lib/i18n";
import { animateVisiblePageReveal } from "../lib/pageReveal";
import {
  ago,
  byPosition,
  statusTitle,
  type FlowStage,
  type Goal,
  type Task,
} from "../lib/types";
import { AgentBot } from "./AgentBot";
import { AreaMark } from "./AreaMark";
import { Glyph } from "./BoardFilters";
import { Icon } from "./Icon";
import { Segmented } from "./Segmented";
import { menuRequest, type MenuRequest } from "./TaskMenu";

/** What the list is grouped by. */
export type ListGrouping = "area" | "goal" | "who";
const groupings: ListGrouping[] = ["area", "goal", "who"];
const groupingLabel: Record<ListGrouping, () => string> = {
  area: () => t("Area"),
  goal: () => t("Goal"),
  who: () => t("Who"),
};

interface Group {
  key: string;
  head: ReactNode;
  tasks: Task[];
}

/**
 * The board as a list: what waits for you on top, then the rest grouped by area, goal or who has
 * it. A row is a task, the trail of the project's stages it has gone through, who has it and for
 * how long it has been in its stage.
 */
export function BoardList({
  projectId,
  controlsHost,
  previewLimit,
  stages,
  activeGoal,
  tasks,
  goals,
  landedId,
  selectedId,
  menuId,
  onMenu,
  onOpen,
}: {
  projectId: string;
  controlsHost?: HTMLElement | null;
  previewLimit?: number;
  stages: FlowStage[];
  activeGoal?: Goal;
  tasks: Task[];
  goals: Goal[];
  /** Recently moved row, highlighted once it lands in its new place. */
  landedId?: string | null;
  selectedId?: string | null;
  menuId?: string | null;
  onMenu?: (request: MenuRequest) => void;
  onOpen: (task: Task) => void;
}) {
  const profiles = useAgentProfiles();
  const [grouping, setGrouping] = useStoredState<ListGrouping>(
    `trama.listGrouping.${projectId}`,
    (saved) =>
      groupings.includes(saved as ListGrouping)
        ? (saved as ListGrouping)
        : "area",
    (value) => value,
  );
  const [closed, setClosed] = useStoredState<string[]>(
    `trama.listClosedGroups.${projectId}`,
    (saved) => {
      try {
        const value: unknown = JSON.parse(saved ?? "null");
        return Array.isArray(value)
          ? value.filter((key) => typeof key === "string")
          : [];
      } catch {
        return [];
      }
    },
    JSON.stringify,
  );
  const scroll = useRef<HTMLDivElement>(null);
  const previousGrouping = useRef(grouping);
  useLayoutEffect(() => {
    if (previousGrouping.current === grouping) return;
    previousGrouping.current = grouping;
    return animateVisiblePageReveal(
      scroll.current,
      ".work-group:not(.waiting) .work-group-head, .work-group:not(.waiting) [data-collapsed='false'] .work-row",
      60,
      Infinity,
    );
  }, [grouping]);
  const waiting = useMemo(
    () => tasks.filter((task) => task.status === "review").sort(byPosition),
    [tasks],
  );
  const groups = useMemo<Group[]>(() => {
    const rest = tasks.filter((task) => task.status !== "review");
    if (grouping === "area")
      return areaGroups(rest, activeGoal).map((group) => ({
        key: `area:${group.name ?? ""}`,
        head: (
          <>
            <AreaMark area={group.name} size={12} />
            <span className="truncate">{group.name ?? t("No area")}</span>
          </>
        ),
        tasks: group.tasks,
      }));
    if (grouping === "goal") {
      const named = goals.map((goal) => ({
        key: `goal:${goal.id}`,
        goal: goal as Goal | null,
        tasks: rest.filter((task) => task.goalId === goal.id).sort(byPosition),
      }));
      named.push({
        key: "goal:",
        goal: null,
        tasks: rest.filter((task) => !task.goalId).sort(byPosition),
      });
      return named
        .filter((group) => group.tasks.length)
        .map((group) => ({
          key: group.key,
          head: (
            <>
              <Icon name="target" size={12} />
              <span className="truncate">
                {group.goal?.name ?? t("Tasks without a goal")}
              </span>
              {group.goal?.version && (
                <span className="version-tag">{group.goal.version}</span>
              )}
            </>
          ),
          tasks: group.tasks,
        }));
    }
    const holders = new Map<string, Task[]>();
    for (const task of rest) {
      const key =
        task.assignee === "user"
          ? "user"
          : `agent:${task.agentProfileId ?? ""}`;
      holders.set(key, [...(holders.get(key) ?? []), task]);
    }
    return [...holders.entries()]
      .sort(([a], [b]) =>
        a === "user" ? -1 : b === "user" ? 1 : a.localeCompare(b),
      )
      .map(([key, own]) => {
        const profile = profiles.get(key.slice(6));
        return {
          key: `who:${key}`,
          head: (
            <>
              <Glyph
                who={key === "user" ? "user" : "agent"}
                profileId={profile?.id}
              />
              <span className="truncate">
                {key === "user" ? t("You") : agentName(profile)}
              </span>
            </>
          ),
          tasks: own.sort(byPosition),
        };
      });
  }, [tasks, grouping, goals, activeGoal, profiles]);
  function toggle(key: string) {
    setClosed((value) =>
      value.includes(key)
        ? value.filter((entry) => entry !== key)
        : [...value, key],
    );
  }
  const row = (task: Task) => (
    <ListRow
      key={task.id}
      task={task}
      stages={stages}
      landed={landedId === task.id}
      selected={selectedId === task.id || menuId === task.id}
      onMenu={onMenu}
      onOpen={() => onOpen(task)}
    />
  );
  const controls = (
    <div className="work-tools">
      <Segmented
        label={t("Group by")}
        size="small"
        options={groupings.map((value) => ({
          value,
          label: groupingLabel[value](),
        }))}
        value={grouping}
        onChange={setGrouping}
      />
    </div>
  );
  return (
    <div className="board-list scroll" ref={scroll}>
      {controlsHost === undefined
        ? controls
        : controlsHost && createPortal(controls, controlsHost)}
      <div className="work-list">
        {tasks.length === 0 ? (
          <div className="empty-state">
            <Icon name="board" size={22} />
            <strong>{t("No tasks to show")}</strong>
          </div>
        ) : (
          <>
            <ListHead />
            {waiting.length > 0 && (
              <section className="work-group waiting">
                <h2 className="work-group-head">
                  <GroupHead
                    open={!closed.includes("waiting")}
                    onToggle={() => toggle("waiting")}
                    count={waiting.length}
                  >
                    {t("Waiting for you")}
                  </GroupHead>
                </h2>
                <GroupRows collapsed={closed.includes("waiting")}>
                  {waiting.slice(0, previewLimit).map(row)}
                </GroupRows>
              </section>
            )}
            {groups.slice(0, previewLimit).map((group) => (
              <section className="work-group" key={group.key}>
                <h2 className="work-group-head">
                  <GroupHead
                    open={!closed.includes(group.key)}
                    onToggle={() => toggle(group.key)}
                    count={group.tasks.length}
                  >
                    {group.head}
                  </GroupHead>
                </h2>
                <GroupRows collapsed={closed.includes(group.key)}>
                  {group.tasks.slice(0, previewLimit).map(row)}
                </GroupRows>
              </section>
            ))}
          </>
        )}
      </div>
    </div>
  );
}

function GroupRows({
  collapsed,
  children,
}: {
  collapsed: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className="work-group-content"
      data-collapsed={collapsed}
      inert={collapsed}
    >
      <ul className="rows">{children}</ul>
    </div>
  );
}

function GroupHead({
  open,
  onToggle,
  count,
  children,
}: {
  open: boolean;
  onToggle: () => void;
  count: number;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className="board-area-heading"
      aria-expanded={open}
      onClick={onToggle}
    >
      <Icon name="chevronRight" size={12} />
      {children}
      <span className="count">{count}</span>
    </button>
  );
}

function ListHead() {
  return (
    <div className="work-head" aria-hidden="true">
      <span>{t("Task")}</span>
      <span>{t("Current stage")}</span>
      <span>{t("With")}</span>
      <span>{t("In stage for")}</span>
    </div>
  );
}

const stageTrailLimit = 42;

/** Shows completed stages in green and the current stage in its holder's color. */
export function StageTrail({
  task,
  stages,
}: {
  task: Task;
  stages: FlowStage[];
}) {
  const profile = useAgentProfile(task.agentProfileId);
  const current = taskStage(task, stages);
  const label = current ? stageName(current) : statusTitle[task.status];
  const at = stages.findIndex((stage) => stage.id === current?.id);
  const start =
    at >= stageTrailLimit ? at - Math.floor(stageTrailLimit / 2) : 0;
  const color =
    task.assignee === "agent"
      ? (agentColor(profile) ?? "var(--agent)")
      : "var(--accent)";
  return (
    <span className="work-stage">
      <span
        className="stage-trail"
        style={{ "--who": color } as CSSProperties}
        aria-hidden="true"
      >
        {stages.slice(start, start + stageTrailLimit).map((stage, offset) => (
          <i
            key={stage.id}
            className={
              task.status === "done" || start + offset < at
                ? "past"
                : stage.id === current?.id
                  ? "now"
                  : "next"
            }
            data-tooltip={stageName(stage)}
          />
        ))}
      </span>
      <span className="truncate" data-tooltip={label}>
        {label}
      </span>
    </span>
  );
}

/** Who has the task: the face and the name, an agent at work hopping and then dozing. */
export function Holder({ task }: { task: Task }) {
  const work = useWorkState(task);
  const profile = useAgentProfile(task.agentProfileId);
  return (
    <span className="work-with list-who">
      {profile && work ? (
        <span className={`list-bot ${work}`}>
          <AgentBot
            shape={profile.shape}
            eyes={work === "stopped" ? "sleepy" : profile.eyes}
            color={agentColor(profile)}
            className="glyph"
          />
        </span>
      ) : (
        <Glyph who={task.assignee} profileId={task.agentProfileId} />
      )}
      <span className="truncate">
        {task.assignee === "user"
          ? t("You")
          : profile
            ? shortName(profile.displayName)
            : agentName(undefined)}
      </span>
    </span>
  );
}

function ListRow({
  task,
  stages,
  landed,
  selected,
  onMenu,
  onOpen,
}: {
  task: Task;
  stages: FlowStage[];
  landed: boolean;
  selected: boolean;
  onMenu?: (request: MenuRequest) => void;
  onOpen: () => void;
}) {
  return (
    <li
      className={`work-row ${landed ? "landed" : ""} ${selected ? "selected" : ""}`}
      data-task-id={task.id}
    >
      <button
        className="row-button"
        type="button"
        aria-haspopup={onMenu ? "menu" : undefined}
        onClick={onOpen}
        onContextMenu={(event) => {
          const request = onMenu && menuRequest(event, task);
          if (request) onMenu(request);
        }}
        onKeyDown={(event) => {
          const request = onMenu && menuRequest(event, task);
          if (request) onMenu(request);
        }}
      >
        <span className="row-title">
          <span className="truncate">{task.title}</span>
          {task.repositoryBranch && (
            <span data-tooltip={task.repositoryBranch}>
              <Icon name="branch" size={12} />
            </span>
          )}
          {task.pullRequestNumber && (
            <span data-tooltip={`${t("PR")} ${task.pullRequestNumber}`}>
              <Icon name="pullRequest" size={12} />
            </span>
          )}
        </span>
        <StageTrail task={task} stages={stages} />
        <Holder task={task} />
        <span className="list-cell list-when">{ago(task.updatedAt)}</span>
      </button>
    </li>
  );
}
