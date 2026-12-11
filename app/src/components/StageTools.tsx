import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import {
  deleteFlowStage,
  errorMessage,
  moveFlowStage,
  moveFlowTask,
  saveFlowStage,
} from "../lib/api";
import { stageName, taskStage } from "../lib/flow";
import { t, type Key } from "../lib/i18n";
import {
  statusTitle,
  type FlowStage,
  type Task,
  type TaskStatus,
} from "../lib/types";

import { Field } from "./Field";
import { laneOf } from "./Board";
import { Icon, StatusIcon } from "./Icon";
import { Modal, ModalActions } from "./Modal";
import { PendingButton } from "./PendingButton";
import { Select } from "./Select";
import { ContextMenu, type MenuItem } from "./Sidebar";

const statuses = Object.keys(statusTitle) as TaskStatus[];
const statusHint: Record<TaskStatus, Key> = {
  backlog: "Ideas without priority. Outside the agent's queue.",
  todo: "Ready to start. With the agent, it joins its queue.",
  inProgress: "Someone is working on it.",
  review: "Waiting for your review.",
  done: "Leaves the board for the Archive.",
};

const moveTo = (count: number) =>
  count === 1 ? t("Move its task to") : t("Move its {0} tasks to", [count]);

/** What the board asked of its flow: a column's menu, one of its dialogs, or the whole flow. */
export type StageTool =
  | { kind: "menu" | "status"; stage: FlowStage; trigger: HTMLElement }
  | { kind: "rename" | "delete"; stage: FlowStage }
  | { kind: "new"; after: FlowStage }
  | { kind: "flow" };

/** The stages in the board's order: by status, then by their place in the flow. */
const inBoardOrder = (stages: FlowStage[]) =>
  [...stages].sort(
    (a, b) =>
      statuses.indexOf(a.status) - statuses.indexOf(b.status) ||
      a.position - b.position,
  );

/**
 * Edits the project's flow from the board: the menu of a stage's column and the dialogs it opens,
 * and the flow page with every stage grouped by status. Each change reloads the board.
 */
export function StageTools({
  tool,
  projectId,
  stages,
  tasks,
  onTool,
  onChanged,
  notify,
}: {
  tool: StageTool;
  projectId: string;
  stages: FlowStage[];
  /** The project's tasks, the concluded ones included: they count toward their stage. */
  tasks: Task[];
  onTool: (tool: StageTool | null) => void;
  onChanged: () => Promise<unknown>;
  notify: (message: string, error?: boolean) => void;
}) {
  const [busy, setBusy] = useState(false);
  const ordered = inBoardOrder(stages);
  const siblings = (stage: FlowStage) =>
    ordered.filter((item) => item.status === stage.status);
  const held = (stage: FlowStage) =>
    tasks.filter((task) => taskStage(task, stages)?.id === stage.id);
  async function run(change: () => Promise<unknown>) {
    setBusy(true);
    try {
      await change();
      await onChanged();
      return true;
    } catch (error) {
      notify(errorMessage(error), true);
      return false;
    } finally {
      setBusy(false);
    }
  }
  /** One place toward the start or the end of its status, among the stages that share it. */
  function shift(stage: FlowStage, step: -1 | 1) {
    const list = siblings(stage);
    const neighbour = list[list.indexOf(stage) + step];
    if (!neighbour) return Promise.resolve(false);
    if (step === 1)
      return run(() => moveFlowStage(projectId, stage.id, neighbour.id));
    // Positions are shared by every status: going before the neighbour is going after the stage
    // that comes before it in the whole flow.
    const flow = [...stages]
      .sort((a, b) => a.position - b.position)
      .filter((item) => item.id !== stage.id);
    const after = flow[flow.indexOf(neighbour) - 1]?.id ?? null;
    return run(() => moveFlowStage(projectId, stage.id, after));
  }
  async function create(after: FlowStage, name: string) {
    let created: FlowStage | null = null;
    const done = await run(async () => {
      created = await saveFlowStage(projectId, null, name, after.status);
      await moveFlowStage(projectId, created.id, after.id);
    });
    return done ? created : null;
  }
  /** Deletes the stage; its tasks go to `target`, or to the first stage of their status. */
  function remove(stage: FlowStage, target: string | null) {
    const tasksOf = held(stage);
    return run(async () => {
      if (target)
        for (const task of tasksOf) await moveFlowTask(task, target, null);
      await deleteFlowStage(projectId, stage.id);
    });
  }
  function askDelete(stage: FlowStage) {
    if (stage.status !== "backlog" && siblings(stage).length < 2) {
      notify(t("Every status needs at least one stage."), true);
      onTool(null);
    } else onTool({ kind: "delete", stage });
  }

  if (tool.kind === "menu") {
    const { stage, trigger } = tool;
    const list = siblings(stage);
    const at = list.indexOf(stage);
    const rect = trigger.getBoundingClientRect();
    const items: MenuItem[] = [
      {
        label: t("Rename"),
        icon: "pencil",
        onSelect: () => onTool({ kind: "rename", stage }),
      },
      {
        label: t("Status"),
        leading: <StatusIcon status={stage.status} size={14} />,
        hint: statusTitle[stage.status],
        onSelect: () => onTool({ kind: "status", stage, trigger }),
      },
    ];
    if (at > 0)
      items.push({
        label: t("Move left"),
        icon: "chevronLeft",
        separated: true,
        onSelect: () => void shift(stage, -1),
      });
    if (at < list.length - 1)
      items.push({
        label: t("Move right"),
        icon: "chevronRight",
        separated: at === 0,
        onSelect: () => void shift(stage, 1),
      });
    items.push(
      {
        label: t("New stage after this one"),
        icon: "plus",
        separated: list.length < 2,
        onSelect: () => onTool({ kind: "new", after: stage }),
      },
      {
        label: t("Delete stage"),
        icon: "trash",
        separated: true,
        danger: true,
        onSelect: () => askDelete(stage),
      },
    );
    return (
      <ContextMenu
        x={rect.right}
        align="end"
        className="stage-menu"
        y={rect.bottom + 4}
        label={stageName(stage)}
        anchor={{ current: trigger }}
        items={items}
        onClose={(restoreFocus) => {
          if (restoreFocus) trigger.focus();
          // Choosing a row has already asked for what comes next.
          onTool(null);
        }}
      />
    );
  }
  if (tool.kind === "status") {
    const { stage, trigger } = tool;
    const rect = trigger.getBoundingClientRect();
    return (
      <ContextMenu
        x={rect.left}
        y={rect.bottom + 4}
        label={t("Status")}
        heading={t("Status")}
        items={statuses
          .filter((status) => status !== "done")
          .map((status) => ({
            label: statusTitle[status],
            leading: <StatusIcon status={status} />,
            checked: stage.status === status,
            onSelect: () =>
              stage.status !== status &&
              void run(() =>
                saveFlowStage(projectId, stage.id, stage.name, status),
              ),
          }))}
        onClose={(restoreFocus) => {
          if (restoreFocus) trigger.focus();
          onTool(null);
        }}
      />
    );
  }
  if (tool.kind === "rename" || tool.kind === "new")
    return (
      <StageName
        title={
          tool.kind === "new"
            ? t("New stage after {0}", [stageName(tool.after)])
            : t("Rename stage")
        }
        initial={tool.kind === "new" ? "" : stageName(tool.stage)}
        action={tool.kind === "new" ? t("Create stage") : t("Save stage")}
        busy={busy}
        onClose={() => onTool(null)}
        onSave={async (name) => {
          const saved =
            tool.kind === "new"
              ? await create(tool.after, name)
              : await run(() =>
                  saveFlowStage(
                    projectId,
                    tool.stage.id,
                    name,
                    tool.stage.status,
                  ),
                );
          if (saved) onTool(null);
        }}
      />
    );
  if (tool.kind === "delete")
    return (
      <StageDelete
        stage={tool.stage}
        count={held(tool.stage).length}
        others={siblings(tool.stage).filter((item) => item !== tool.stage)}
        busy={busy}
        onClose={() => onTool(null)}
        onDelete={async (target) => {
          if (await remove(tool.stage, target)) onTool(null);
        }}
      />
    );
  return (
    <FlowEditor
      ordered={ordered}
      busy={busy}
      held={(stage) => held(stage).length}
      onClose={() => onTool(null)}
      onRename={(stage, name) =>
        run(() => saveFlowStage(projectId, stage.id, name, stage.status))
      }
      onShift={shift}
      onAdd={async (status) => {
        const last = ordered.filter((item) => item.status === status).at(-1);
        if (last) return create(last, t("New stage"));
        let created: FlowStage | null = null;
        await run(async () => {
          created = await saveFlowStage(
            projectId,
            null,
            t("New stage"),
            status,
          );
        });
        return created;
      }}
      onDelete={remove}
    />
  );
}

function StageName({
  title,
  initial,
  action,
  busy,
  onClose,
  onSave,
}: {
  title: string;
  initial: string;
  action: string;
  busy: boolean;
  onClose: () => void;
  onSave: (name: string) => void;
}) {
  const [name, setName] = useState(initial);
  return (
    <Modal
      title={title}
      onClose={onClose}
      className="stage-name-modal"
      hideClose
    >
      <form
        className="modal-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (name.trim()) onSave(name.trim());
        }}
      >
        <div className="modal-body">
          <Field label={t("Name")}>
            {({ id }) => (
              <input
                id={id}
                className="input"
                value={name}
                maxLength={80}
                required
                data-autofocus
                placeholder={t("E.g. Implementation")}
                onChange={(event) => setName(event.target.value)}
              />
            )}
          </Field>
        </div>
        <ModalActions onCancel={onClose}>
          <PendingButton
            type="submit"
            className="button primary"
            disabled={!name.trim()}
            pending={busy}
            pendingLabel={t("Saving")}
          >
            <span className="button-label">{action}</span>
          </PendingButton>
        </ModalActions>
      </form>
    </Modal>
  );
}

/** Confirms a deletion, and with tasks in the stage, which stage of the same status takes them. */
function StageDelete({
  stage,
  count,
  others,
  busy,
  onClose,
  onDelete,
}: {
  stage: FlowStage;
  count: number;
  others: FlowStage[];
  busy: boolean;
  onClose: () => void;
  onDelete: (target: string | null) => void;
}) {
  const [target, setTarget] = useState(others[0]?.id ?? "");
  return (
    <Modal
      title={t("Delete stage “{0}”", [stageName(stage)])}
      hideClose
      onClose={onClose}
      className="stage-name-modal"
    >
      <div className="modal-body">
        {count && others.length > 0 ? (
          <Field label={moveTo(count)}>
            {({ id, labelId }) => (
              <Select
                id={id}
                labelledBy={labelId}
                value={target}
                options={others.map((item) => ({
                  value: item.id,
                  label: stageName(item),
                  icon: <StatusIcon status={item.status} />,
                }))}
                onChange={setTarget}
              />
            )}
          </Field>
        ) : (
          <p className="modal-text">
            {count
              ? t("Tasks stay in Backlog without a custom stage.")
              : t("The stage has no tasks. Its column leaves the board.")}
          </p>
        )}
      </div>
      <ModalActions onCancel={onClose}>
        <PendingButton
          type="button"
          className="button danger"
          pending={busy}
          pendingLabel={t("Deleting")}
          data-autofocus
          onClick={() => onDelete(count && others.length ? target : null)}
        >
          <span className="button-label">{t("Delete stage")}</span>
        </PendingButton>
      </ModalActions>
    </Modal>
  );
}

/**
 * Every stage of the flow, grouped by status: renamed in place, moved up and down within its
 * status, added and deleted. Beside them, the board those stages make, as columns.
 */
function FlowEditor({
  ordered,
  busy: saving,
  held,
  onClose,
  onRename,
  onShift,
  onAdd,
  onDelete,
}: {
  ordered: FlowStage[];
  busy: boolean;
  held: (stage: FlowStage) => number;
  onClose: () => void;
  onRename: (stage: FlowStage, name: string) => Promise<boolean>;
  onShift: (stage: FlowStage, step: -1 | 1) => Promise<boolean>;
  onAdd: (status: TaskStatus) => Promise<FlowStage | null>;
  onDelete: (stage: FlowStage, target: string | null) => Promise<boolean>;
}) {
  const body = useRef<HTMLDivElement>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const busy = saving || removing !== null;
  const seen = useRef<Set<string> | null>(null);
  useLayoutEffect(() => {
    const previous = seen.current;
    seen.current = new Set(ordered.map((stage) => stage.id));
    if (
      !previous ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const rows = body.current?.querySelectorAll<HTMLElement>("[data-stage-id]");
    rows?.forEach((row) => {
      if (previous.has(row.dataset.stageId!)) return;
      row.animate(
        [
          { height: "0px", opacity: 0, marginBottom: "-4px" },
          {
            height: `${row.getBoundingClientRect().height}px`,
            opacity: 1,
            marginBottom: "0px",
          },
        ],
        { duration: 280, easing: "cubic-bezier(.22, 1, .36, 1)" },
      );
    });
  }, [ordered]);
  async function removeStage(stage: FlowStage, target: string | null) {
    if (busy) return false;
    setRemoving(stage.id);
    const item = [
      ...(body.current?.querySelectorAll<HTMLElement>("[data-stage-id]") ?? []),
    ].find((node) => node.dataset.stageId === stage.id);
    let animation: Animation | undefined;
    let deleted = false;
    try {
      if (
        item &&
        !window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ) {
        animation = item.animate(
          [
            {
              height: `${item.getBoundingClientRect().height}px`,
              opacity: 1,
              marginBottom: "0px",
            },
            { height: "0px", opacity: 0, marginBottom: "-4px" },
          ],
          {
            duration: 240,
            easing: "cubic-bezier(.4, 0, .2, 1)",
            fill: "forwards",
          },
        );
        await animation.finished;
      }
      deleted = await onDelete(stage, target);
      return deleted;
    } finally {
      // Keep the collapsed frame until React unmounts the deleted row.
      if (!deleted) animation?.cancel();
      setRemoving(null);
    }
  }
  const [fresh, setFresh] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<{
    id: string;
    target: string;
  } | null>(null);
  // The board's width when the flow opened: it says whether the columns still fit.
  const [width] = useState(
    () => document.querySelector<HTMLElement>(".board")?.clientWidth ?? 0,
  );
  const columns = ordered.filter((stage) => stage.status !== "done");
  const count = columns.length + 1;
  // The board's columns are 320px at least, 8px apart, inside 24px and 20px of padding.
  const overflow = width > 0 && count * 328 - 8 > width - 44;
  const fits = overflow ? Math.max(1, Math.floor((width - 36) / 328)) : count;
  // Few columns still read as a small board with their names, more only as marks.
  const mini = count <= 12;
  return (
    <Modal title={t("Project flow")} onClose={onClose} className="flow-modal">
      <div ref={body} className="modal-body flow-editor">
        <div className="flow-editor-stages">
          <p className="flow-editor-lead">
            {t(
              "Each stage is a board column, in the order of this page. A stage's status tells the agent what to do with its tasks.",
            )}
          </p>
          {statuses.map((status) => {
            const list = ordered.filter((stage) => stage.status === status);
            return (
              <section
                key={status}
                className="flow-editor-group"
                aria-label={statusTitle[status]}
              >
                <header>
                  <StatusIcon status={status} />
                  <strong>{statusTitle[status]}</strong>
                  <small>{t(statusHint[status])}</small>
                </header>
                {list.map((stage, index) => {
                  const tasks = held(stage);
                  const name = stageName(stage);
                  const open = confirming?.id === stage.id;
                  return (
                    <div
                      key={stage.id}
                      data-stage-id={stage.id}
                      className="flow-editor-item"
                    >
                      <div className="flow-editor-row">
                        <input
                          // A rename saved elsewhere refreshes the field.
                          key={stage.name}
                          className="flow-editor-name"
                          defaultValue={name}
                          maxLength={80}
                          aria-label={t("Stage name")}
                          autoFocus={fresh === stage.id}
                          onFocus={(event) =>
                            fresh === stage.id && event.currentTarget.select()
                          }
                          onKeyDown={(event) => {
                            if (event.key === "Enter")
                              event.currentTarget.blur();
                            if (event.key === "Escape") {
                              event.currentTarget.value = name;
                              event.currentTarget.blur();
                              event.preventDefault();
                            }
                          }}
                          onBlur={(event) => {
                            const next = event.currentTarget.value.trim();
                            if (!next) event.currentTarget.value = name;
                            else if (next !== name) void onRename(stage, next);
                          }}
                        />
                        <span className="count">
                          {tasks === 1 ? t("1 task") : t("{0} tasks", [tasks])}
                        </span>
                        {/* Delivered is the way off the board: one stage, always last. */}
                        {status !== "done" && (
                          <>
                            <button
                              type="button"
                              className="icon-button small"
                              aria-label={t("Move {0} up", [name])}
                              disabled={busy || index === 0}
                              onClick={() => void onShift(stage, -1)}
                            >
                              <Icon name="arrowUp" size={13} />
                            </button>
                            <button
                              type="button"
                              className="icon-button small"
                              aria-label={t("Move {0} down", [name])}
                              disabled={busy || index === list.length - 1}
                              onClick={() => void onShift(stage, 1)}
                            >
                              <Icon name="arrowDown" size={13} />
                            </button>
                          </>
                        )}
                        {(status !== "done" || list.length > 1) && (
                          <button
                            type="button"
                            className="icon-button small danger-hover"
                            aria-label={t("Delete {0}", [name])}
                            data-tooltip={
                              list.length < 2 && status !== "backlog"
                                ? t("Every status needs at least one stage.")
                                : undefined
                            }
                            disabled={
                              busy || (list.length < 2 && status !== "backlog")
                            }
                            onClick={() => {
                              const other = list.find(
                                (item) => item !== stage,
                              )!;
                              if (tasks)
                                setConfirming({
                                  id: stage.id,
                                  target: other?.id ?? "",
                                });
                              else void removeStage(stage, null);
                            }}
                          >
                            <Icon name="trash" size={13} />
                          </button>
                        )}
                      </div>
                      {open && (
                        <div className="flow-editor-confirm">
                          <span>
                            {list.length > 1
                              ? tasks === 1
                                ? t("Move 1 task to")
                                : t("Move {0} tasks to", [tasks])
                              : t(
                                  "Tasks stay in Backlog without a custom stage.",
                                )}
                          </span>
                          {list.length > 1 && (
                            <Select
                              size="sm"
                              label={t("Stage that takes the tasks")}
                              value={confirming.target}
                              options={list
                                .filter((item) => item !== stage)
                                .map((item) => ({
                                  value: item.id,
                                  label: stageName(item),
                                }))}
                              onChange={(target) =>
                                setConfirming({ id: stage.id, target })
                              }
                            />
                          )}
                          <div className="flow-editor-confirm-actions">
                            <button
                              type="button"
                              className="button ghost small"
                              onClick={() => setConfirming(null)}
                            >
                              <span className="button-label">
                                {t("Cancel")}
                              </span>
                            </button>
                            <button
                              type="button"
                              className="button small danger"
                              disabled={busy}
                              onClick={async () => {
                                if (
                                  await removeStage(
                                    stage,
                                    confirming.target || null,
                                  )
                                )
                                  setConfirming(null);
                              }}
                            >
                              <span className="button-label">
                                {t("Delete|stage")}
                              </span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
                {status !== "done" && (
                  <button
                    type="button"
                    className="flow-editor-add"
                    disabled={busy}
                    onClick={async () => {
                      const created = await onAdd(status);
                      if (created) setFresh(created.id);
                    }}
                  >
                    <Icon name="plus" size={12} />
                    <span className="button-label">
                      {t("New stage in {0}", [statusTitle[status]])}
                    </span>
                  </button>
                )}
              </section>
            );
          })}
        </div>
        <aside className="flow-editor-preview" aria-label={t("Board preview")}>
          <h3>{t("How the board looks")}</h3>
          {mini ? (
            // The board in small: every column with its name and a block per task, a few at most.
            <div
              className="flow-mini scroll"
              style={{ "--mini-seen": fits } as CSSProperties}
            >
              {[...columns, null].map((stage) => {
                const status = stage?.status ?? "done";
                const name = stage ? stageName(stage) : t("Delivered|tasks");
                const tasks = stage
                  ? held(stage)
                  : ordered
                      .filter((item) => item.status === "done")
                      .reduce((sum, item) => sum + held(item), 0);
                return (
                  <div
                    key={stage?.id ?? "done"}
                    className="flow-mini-column"
                    data-tooltip={name}
                    style={laneOf(status)}
                  >
                    <span>
                      <StatusIcon status={status} size={10} />
                      <b />
                    </span>
                    {Array.from({ length: Math.min(tasks, 3) }, (_, index) => (
                      <i key={index} />
                    ))}
                  </div>
                );
              })}
              {overflow && (
                <span className="flow-mini-window" aria-hidden="true" />
              )}
            </div>
          ) : (
            // Too many columns to read in small: a mark per column in its status's colour.
            <div
              className="flow-ruler"
              style={{ "--ruler-seen": fits / count } as CSSProperties}
            >
              {columns.map((stage) => (
                <i
                  key={stage.id}
                  data-tooltip={stageName(stage)}
                  style={laneOf(stage.status)}
                />
              ))}
              <i data-tooltip={t("Delivered|tasks")} style={laneOf("done")} />
              {overflow && (
                <span className="flow-ruler-window" aria-hidden="true" />
              )}
            </div>
          )}
          {width > 0 && (
            <p className="flow-ruler-verdict">
              {overflow
                ? t(
                    "{0} columns, {1} at a time in this window. The statuses show at the foot of the board.",
                    [count, fits],
                  )
                : t("{0} columns: they fit in this window.", [count])}
            </p>
          )}
        </aside>
      </div>
    </Modal>
  );
}
