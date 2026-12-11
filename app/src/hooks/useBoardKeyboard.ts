import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import type { Task, TaskStatus } from "../lib/types";
import { t } from "../lib/i18n";

/** A board column, left to right: a stage, or a status without one. */
export interface BoardColumn {
  id: string;
  name: string;
  status: TaskStatus;
  /** Set when the column is a stage: a card dropped in it takes that stage. */
  stageId?: string;
  tasks: Task[];
}
/** A keyboard move in progress: target column and index among the column's other cards. */
type Move = { taskId: string; column: string; index: number };

/**
 * Keyboard moves: Space picks a card up, ←/→ choose the column (entering at the top, as before),
 * ↑/↓ choose the position, Space drops it and Esc cancels.
 */
export function useBoardKeyboard(
  columns: BoardColumn[],
  onMove: (
    id: string,
    status: TaskStatus,
    afterId: string | null,
    stageId?: string,
  ) => void,
) {
  const [move, setMove] = useState<Move | null>(null);
  const current = useRef<Move | null>(null);
  const committed = useRef<{ id: string; column: string } | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const all = columns.flatMap((column) => column.tasks);
  const columnOf = (task: Task) =>
    columns.find((column) => column.tasks.some((t) => t.id === task.id));
  const byId = (id: string) => columns.find((column) => column.id === id);
  const others = (id: string, taskId: string) =>
    (byId(id)?.tasks ?? []).filter((task) => task.id !== taskId);
  const originIndex = (task: Task) =>
    columnOf(task)?.tasks.findIndex((t) => t.id === task.id) ?? 0;
  function update(value: Move | null) {
    current.current = value;
    setMove(value);
  }
  function cancel() {
    const wasMoving = current.current !== null;
    update(null);
    setAnnouncement(wasMoving ? t("Move cancelled.") : "");
  }
  useEffect(() => {
    const finished = committed.current;
    if (
      finished &&
      byId(finished.column)?.tasks.some((t) => t.id === finished.id)
    ) {
      // Keep focus on the moved card once it is drawn in its new place.
      const card = document.querySelector<HTMLElement>(
        `[data-task-id="${CSS.escape(finished.id)}"]`,
      );
      card?.focus({ preventScroll: true });
      card?.scrollIntoView({ block: "nearest", inline: "nearest" });
      committed.current = null;
    }
    if (current.current && !all.some((t) => t.id === current.current?.taskId))
      update(null);
  }, [columns]);
  const where = (id: string, index: number, total: number) =>
    t("{0}, position {1} of {2}", [byId(id)?.name ?? "", index + 1, total + 1]);
  function handle(task: Task, event: KeyboardEvent<HTMLDivElement>): boolean {
    const active = current.current?.taskId === task.id ? current.current : null;
    const stop = () => {
      event.preventDefault();
      event.stopPropagation();
    };
    if (event.code === "Space") {
      stop();
      if (active) {
        update(null);
        const list = others(active.column, task.id);
        const column = byId(active.column);
        const unchanged =
          active.column === columnOf(task)?.id &&
          active.index === originIndex(task);
        if (!unchanged && column) {
          committed.current = { id: task.id, column: column.id };
          onMove(
            task.id,
            column.status,
            list[active.index - 1]?.id ?? null,
            column.stageId,
          );
        }
        setAnnouncement(
          unchanged
            ? t("{0}. Stays in the same place.", [task.title])
            : t("{0}. Moved to {1}.", [
                task.title,
                where(active.column, active.index, list.length),
              ]),
        );
      } else {
        committed.current = null;
        const column = columnOf(task);
        if (!column) return false;
        update({
          taskId: task.id,
          column: column.id,
          index: originIndex(task),
        });
        setAnnouncement(
          t("{0}. Use the arrows to choose the column and position.", [
            task.title,
          ]),
        );
      }
      return true;
    }
    if (!active) return false;
    if (event.code === "Escape") {
      stop();
      cancel();
      return true;
    }
    let next: Move | null = null;
    if (event.code === "ArrowLeft" || event.code === "ArrowRight") {
      const at = columns.findIndex((column) => column.id === active.column);
      const step = event.code === "ArrowRight" ? 1 : -1;
      const column =
        columns[Math.max(0, Math.min(columns.length - 1, at + step))].id;
      next = {
        ...active,
        column,
        index:
          column === active.column
            ? active.index
            : column === columnOf(task)?.id
              ? originIndex(task)
              : 0,
      };
    } else if (event.code === "ArrowUp" || event.code === "ArrowDown") {
      const last = others(active.column, task.id).length;
      const step = event.code === "ArrowDown" ? 1 : -1;
      next = {
        ...active,
        index: Math.max(0, Math.min(last, active.index + step)),
      };
    }
    if (!next) return false;
    stop();
    update(next);
    setAnnouncement(
      t("Target: {0}. Press Space to drop or Esc to cancel.", [
        where(next.column, next.index, others(next.column, task.id).length),
      ]),
    );
    return true;
  }
  const task = move ? all.find((t) => t.id === move.taskId) : undefined;
  return {
    move,
    handle,
    cancel,
    announcement,
    task,
    /** The target differs from where the card already is. */
    changed: Boolean(
      move &&
      task &&
      (move.column !== columnOf(task)?.id || move.index !== originIndex(task)),
    ),
  };
}
