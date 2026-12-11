import type { ButtonHTMLAttributes } from "react";
import type { BoardView, FlowStage, Task, TaskAssignee } from "../lib/types";
import { agentColor, useAgentProfile } from "../lib/agents";
import { AgentBot } from "./AgentBot";
import { Icon, type IconName } from "./Icon";
import { t } from "../lib/i18n";
import { Segmented } from "./Segmented";
import { shortcuts, shortcutLabel, ariaKeys } from "../lib/shortcuts";
import { FilterBar } from "./FilterBar";

import type { BoardFilter } from "../lib/filters";

export type ProjectMode = "project" | "board" | "git" | "notes";

/**
 * The two threads of the app: a ring for you, a diamond for the agent. An agent profile shows its
 * character instead.
 */
export function Glyph({
  who,
  profileId,
}: {
  who: TaskAssignee;
  /** The agent's profile, when it has one. */
  profileId?: string | null;
}) {
  const profile = useAgentProfile(who === "agent" ? profileId : null);
  if (profile)
    return (
      <AgentBot
        shape={profile.shape}
        eyes={profile.eyes}
        color={agentColor(profile)}
        className="glyph"
      />
    );
  return <span className={`glyph ${who}`} aria-hidden="true" />;
}

/**
 * The board's filters over its columns or list. Other tabs have no head.
 */
export function ProjectHeader({
  boardView,
  onListControlsHost,
  stages,
  tasks,
  areas,
  mode,
  filter,
  onFilter,
  onManageLabels,
  onEditFlow,
}: {
  boardView: BoardView;
  onListControlsHost?: (element: HTMLDivElement | null) => void;
  /** The project's flow stages, for the stage filter. */
  stages: FlowStage[];
  /** The tasks offered by the current goal filter. */
  tasks: Task[];
  areas: string[];
  mode: ProjectMode;
  filter: BoardFilter;
  onFilter: (patch: Partial<BoardFilter>) => void;
  onManageLabels: (kind: "categories" | "areas") => void;
  onEditFlow: () => void;
}) {
  const filterBar = (
    <FilterBar
      tasks={tasks}
      areas={areas}
      stages={stages}
      filter={filter}
      onFilter={onFilter}
      onManageLabels={onManageLabels}
    />
  );
  if (mode !== "board") return null;
  return (
    <div className="page-head">
      <div className="board-header-controls">
        {filterBar}
        {boardView === "list" && (
          <div className="list-controls-host" ref={onListControlsHost} />
        )}
        {boardView === "kanban" && (
          <button
            type="button"
            className="button ghost board-edit-flow"
            onClick={onEditFlow}
          >
            <Icon name="route" size={13} />
            <span className="button-label">{t("Edit the flow")}</span>
          </button>
        )}
      </div>
    </div>
  );
}

/** Board formats occupy the action slot only on the Board page. */
export function BoardViews({
  value,
  onChange,
}: {
  value: BoardView;
  onChange: (view: BoardView) => void;
}) {
  const views: { value: BoardView; icon: IconName; label: string }[] = [
    { value: "kanban", icon: "navBoard", label: t("Kanban") },
    { value: "list", icon: "list", label: t("List") },
  ];
  return (
    <Segmented
      className="board-format-tabs"
      size="small"
      label={t("Board view")}
      value={value}
      onChange={onChange}
      options={views.map((view) => ({
        value: view.value,
        label: <Icon name={view.icon} size={14} />,
        props: {
          "aria-label": view.label,
          "data-tooltip": view.label,
        } as ButtonHTMLAttributes<HTMLButtonElement>,
      }))}
    />
  );
}

/** Project pages use the same icons and shortcuts in every view. */
export const projectPages: {
  mode: ProjectMode;
  icon: IconName;
  label: () => string;
  keys: string[];
}[] = [
  {
    mode: "project",
    icon: "layoutGrid",
    label: () => t("Home|project"),
    keys: shortcuts.projectPage,
  },
  {
    mode: "board",
    icon: "navBoard",
    label: () => t("Board"),
    keys: shortcuts.board,
  },
  {
    mode: "git",
    icon: "commit",
    label: () => t("History"),
    keys: shortcuts.git,
  },
  {
    mode: "notes",
    icon: "navNotes",
    label: () => t("Notes"),
    keys: shortcuts.projectNotes,
  },
];

export function ProjectPages({
  value,
  onChange,
}: {
  value: ProjectMode;
  onChange: (mode: ProjectMode) => void;
}) {
  return (
    <Segmented
      className="project-page-tabs"
      size="small"
      label={t("Project view")}
      arrows={false}
      value={value}
      onChange={onChange}
      options={projectPages.map((page) => ({
        value: page.mode,
        label: page.label(),
        props: {
          "aria-label": page.label(),
          "aria-keyshortcuts": ariaKeys(page.keys),
          "data-tooltip": `${page.label()}  ${shortcutLabel(page.keys)}`,
        } as ButtonHTMLAttributes<HTMLButtonElement>,
      }))}
    />
  );
}
