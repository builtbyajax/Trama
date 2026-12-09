import { categoryIcon } from "../lib/categories";
import { createContext, useContext, type KeyboardEvent } from "react";
import { useDraggable } from "@dnd-kit/core";
import { ago, statusTitle, type Task } from "../lib/types";
import {
  agentColor,
  agentName,
  agentTint,
  useAgentProfile,
  useWorkState,
  shortName,
} from "../lib/agents";
import { AgentBot } from "./AgentBot";
import { AgentTrail } from "./AgentTrail";
import { Glyph } from "./BoardFilters";
import { Icon } from "./Icon";
import { menuRequest, type MenuRequest } from "./TaskMenu";
import { areaColor } from "../lib/areas";
import { CardFieldsContext } from "../lib/taskCards";
import { t } from "../lib/i18n";

/** The board project's local branches, to mark a card whose branch is gone; null while unknown. */
export const BranchesContext = createContext<string[] | null>(null);
/** Goal names by id, for the card's goal; empty when the board already shows a single goal. */
export const GoalNamesContext = createContext<Map<string, string>>(new Map());

export const AreaNamesContext = createContext<string[] | null>(null);

export function TaskCardContent({ task }: { task: Task }) {
  const fields = useContext(CardFieldsContext);
  const areaNames = useContext(AreaNamesContext);
  const workState = useWorkState(task);
  const work = fields.owner ? workState : null;
  const agent = task.assignee === "agent";
  const profile = useAgentProfile(agent ? task.agentProfileId : null);
  const branches = useContext(BranchesContext);
  const branch = task.repositoryBranch;
  const goalName = useContext(GoalNamesContext).get(task.goalId ?? "");
  const goal = fields.goal ? goalName : undefined;
  // A done task's branch is expected to go once it is merged; only open work warns.
  const gone = Boolean(
    branch && branches && task.status !== "done" && !branches.includes(branch),
  );
  const pullRequest = fields.pullRequest &&
    (task.pullRequestNumber || task.pullRequestUrl) && (
      <span className="card-pr" data-card-field="pullRequest">
        {t("PR")} {task.pullRequestNumber ?? "↗"}
      </span>
    );
  const documents = fields.documents && task.documentCount > 0 && (
    <span
      className="card-docs"
      data-card-field="documents"
      aria-label={
        task.documentCount === 1
          ? t("1 attached note")
          : t("{0} attached notes", [task.documentCount])
      }
    >
      <Icon name="clip" size={11} />
      {task.documentCount}
    </span>
  );
  return (
    <>
      {work === "live" && <AgentTrail animate={Boolean(profile)} />}
      {profile && work && (
        // While it works, the character walks along the card's top edge; stopped, it sits there
        // and dozes. In the other stages it stays small in the meta line, like your own mark.
        <span
          className={`card-bot perched ${work === "live" ? "walking" : ""}`}
        >
          <AgentBot
            shape={profile.shape}
            eyes={work === "stopped" ? "sleepy" : profile.eyes}
            color={agentColor(profile)}
            size={30}
          />
          {work === "stopped" && (
            <span className="bot-zzz" aria-hidden="true">
              <span>z</span>
              <span>z</span>
              <span>z</span>
            </span>
          )}
        </span>
      )}
      <div className="card-title">{task.title}</div>
      <div className="card-meta">
        {fields.owner && !(profile && work) && (
          <Glyph who={task.assignee} profileId={task.agentProfileId} />
        )}
        {(fields.owner || fields.updated || work) && (
          <span className="card-owner">
            {fields.owner && (
              <span data-card-field="owner">
                {agent ? agentName(profile) : t("You")}
              </span>
            )}
            {fields.owner && fields.updated && (
              <span className="card-meta-separator">{", "}</span>
            )}
            {fields.updated && (
              <span data-card-field="updated">{ago(task.updatedAt)}</span>
            )}
            {work &&
              ` · ${work === "live" ? t("agent working") : t("Stopped")}`}
          </span>
        )}
      </div>
      <div className="card-fields">
        {fields.category && (
          <span
            className="card-category"
            data-card-field="category"
            title={task.category}
          >
            <Icon name={categoryIcon(task.category)} size={12} />
            <span className="truncate">{task.category}</span>
          </span>
        )}
        {fields.area && task.area && (
          <span className="card-area" data-card-field="area">
            <i
              className="area-dot"
              style={{
                background: areaColor(
                  task.area ?? null,
                  areaNames ?? [task.area ?? ""],
                ),
              }}
            />
            <span className="truncate">{task.area}</span>
          </span>
        )}
        {goal && (
          <span className="card-goal" data-card-field="goal" title={goal}>
            <Icon name="target" size={11} />
            <span className="truncate">{goal}</span>
          </span>
        )}
      </div>
      <div className="card-fields">
        {fields.branch && branch && (
          <span
            data-card-field="branch"
            className={`card-branch card-branch-name ${gone ? "gone" : ""}`}
            title={
              gone
                ? t("{0} no longer exists in the repository", [branch])
                : branch
            }
          >
            <Icon name="branch" size={11} />
            <span className="truncate">{branch}</span>
          </span>
        )}
        {fields.commit && task.commitHash && (
          <span className="card-branch" data-card-field="commit">
            <Icon name="commit" size={11} />
            <code>{task.commitHash.slice(0, 8)}</code>
          </span>
        )}
        {pullRequest}
      </div>
      <div className="card-fields">
        {fields.checklist && task.checksTotal > 0 && (
          <span className="card-branch" data-card-field="checklist">
            <Icon name="check" size={11} />
            {task.checksDone}/{task.checksTotal}
          </span>
        )}
        {documents}
      </div>
      {fields.summary && task.agentSummary && (
        <p className="card-summary" data-card-field="summary">
          {task.agentSummary}
        </p>
      )}
    </>
  );
}

export function TaskCard({
  task,
  onOpen,
  landed = false,
  hidden = false,
  dimmed = false,
  selected = false,
  keyboardActive = false,
  menuOpen = false,
  order,
  onKeyboardKey,
  onMenu,
}: {
  task: Task;
  onOpen: () => void;
  landed?: boolean;
  /** Dragged away from its place: kept mounted for the drag, but out of the layout. */
  hidden?: boolean;
  /** Left out by the filters: it stays in its place, faded. */
  dimmed?: boolean;
  /** Open in the task sheet. */
  selected?: boolean;
  keyboardActive?: boolean;
  /** Its right-click menu is open. */
  menuOpen?: boolean;
  /** Visual position in the column (CSS `order`) while a drag slot sits among the cards. */
  order?: number;
  onKeyboardKey?: (event: KeyboardEvent<HTMLDivElement>) => boolean;
  onMenu?: (request: MenuRequest) => void;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: task.id,
  });
  const work = useWorkState(task);
  const profile = useAgentProfile(task.agentProfileId);
  const goal = useContext(GoalNamesContext).get(task.goalId ?? "");
  const state = [
    work && "working",
    work === "stopped" && "stopped",
    (isDragging || keyboardActive) && "drag-origin",
    hidden && "drag-hidden",
    dimmed && "dimmed",
    landed && "landed",
    selected && "selected",
    menuOpen && "menu-open",
    task.status === "done" && "done",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <div
      ref={setNodeRef}
      data-task-id={task.id}
      style={{ ...(work && agentTint(profile)), order }}
      {...listeners}
      {...attributes}
      onMouseDown={(event) => {
        if (event.button !== 0) return;
        // WebKit otherwise starts its own edge scrolling alongside the pointer sensor.
        event.preventDefault();
        event.currentTarget.focus({ preventScroll: true });
      }}
      onClick={() => {
        if (!isDragging) onOpen();
      }}
      aria-pressed={keyboardActive}
      aria-haspopup={onMenu ? "menu" : undefined}
      onContextMenu={(event) => {
        if (!onMenu || isDragging) return;
        const request = menuRequest(event, task);
        if (request) onMenu(request);
      }}
      onKeyDown={(event) => {
        if (onMenu && !isDragging && !keyboardActive) {
          const request = menuRequest(event, task);
          if (request) {
            onMenu(request);
            return;
          }
        }
        if (onKeyboardKey?.(event)) return;
        if (event.key === "Enter" && !isDragging) {
          event.preventDefault();
          onOpen();
        }
      }}
      className={`card ${state}`}
      aria-label={[
        task.title,
        task.category,
        goal && t("goal {0}", [goal]),
        task.assignee === "agent"
          ? profile
            ? shortName(profile.displayName)
            : t("agent")
          : t("you"),
        statusTitle[task.status],
        task.repositoryBranch && t("branch {0}", [task.repositoryBranch]),
        task.documentCount === 1 && t("1 attached note"),
        task.documentCount > 1 && t("{0} attached notes", [task.documentCount]),
        work === "live" && t("agent working"),
        work === "stopped" && t("Stopped"),
      ]
        .filter(Boolean)
        .join(", ")}
    >
      <TaskCardContent task={task} />
    </div>
  );
}
