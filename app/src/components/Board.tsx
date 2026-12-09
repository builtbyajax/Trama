import { attachScrollFade } from "../hooks/scrollFade";
import {
  DndContext,
  DragOverlay,
  MeasuringStrategy,
  PointerSensor,
  pointerWithin,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragMoveEvent,
  type DropAnimation,
} from "@dnd-kit/core";
import { useBoardKeyboard, type BoardColumn } from "../hooks/useBoardKeyboard";
import { useReducedMotion } from "../hooks/useReducedMotion";
import { useBoardPan } from "../hooks/useBoardPan";
import { useDragTilt } from "../hooks/useDragTilt";
import type { CSSProperties, KeyboardEvent, ReactNode, RefObject } from "react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  boardStatuses,
  statusTitle,
  taskCountLabel,
  type FlowStage,
  type Goal,
  type Task,
  type TaskStatus,
} from "../lib/types";
import { laneSections } from "../lib/lanes";
import { stageName } from "../lib/flow";
import { Icon, StatusIcon } from "./Icon";
import { RollingCount } from "./RollingCount";
import {
  AreaNamesContext,
  BranchesContext,
  GoalNamesContext,
  TaskCard,
  TaskCardContent,
} from "./TaskCard";
import type { MenuRequest } from "./TaskMenu";
import { t } from "../lib/i18n";
import { ariaKeys, shortcutLabel, shortcuts } from "../lib/shortcuts";

const columnPageSize = 48;

interface BoardProps {
  previewLimit?: number;
  /** The names of every area of the project, so a color stays with its area. */
  allAreaNames?: string[];
  /** What the filters keep: the other cards stay in their place, faded. */
  matches?: (task: Task) => boolean;
  projectId?: string;
  tasks: Task[];
  /** The project's flow: one column per stage of the board's statuses, in the flow's order. */
  stages?: FlowStage[];
  /** The project's local branches; null while unknown. */
  branches?: string[] | null;
  /** Goals named on the cards; left out when the board shows a single goal. */
  goals?: Goal[];
  /** Recently moved card, highlighted once it lands in its new place. */
  landedId?: string | null;
  /** Task open in the sheet, outlined on the board. */
  selectedId?: string | null;
  /** Task whose right-click menu is open. */
  menuId?: string | null;
  onMenu?: (request: MenuRequest) => void;
  /**
   * `afterId` is the visible card the task goes after, or null for the top of the section.
   * `stageId` is the section it was dropped on, which sets the task's stage.
   */
  onMove: (
    taskId: string,
    status: TaskStatus,
    afterId: string | null,
    stageId?: string,
  ) => void | Promise<void>;
  onOpen: (task: Task) => void;
  /** Concluded tasks under the same filters, the latest first: the board's last column. */
  concluded?: Task[];
  onArchive?: () => void;
  /** The ⋯ of a stage's column, which shows on hover or focus. */
  onColumnMenu?: (stage: FlowStage, trigger: HTMLElement) => void;
  /** The stage whose menu is open. */
  columnMenuId?: string | null;
  /** Offered by the empty board, with no task yet. */
  onNewTask?: () => void;
  onEditFlow?: () => void;
}

/** Where a dragged card would land: a column and an index among the other cards in it. */
interface Drop {
  columnId: string;
  status: TaskStatus;
  index: number;
}

// A card let go outside any column flies back upright into its outline, which it then replaces
// at once: no tilt left at the end, no fade in after it, no jump. The end is measured from where
// both cards really are, since dnd-kit's own measure can be a few pixels off and the card would
// land beside its outline and then snap into it.
const returnAnimation: DropAnimation = {
  duration: 180,
  easing: "cubic-bezier(.2,.8,.2,1)",
  keyframes: ({ active, dragOverlay, transform: { initial } }) => {
    const from = dragOverlay.node.getBoundingClientRect();
    const to = active.node.getBoundingClientRect();
    const at = (x: number, y: number) => `translate3d(${x}px, ${y}px, 0)`;
    return [
      { transform: at(initial.x, initial.y) },
      {
        transform: at(
          initial.x + to.left - from.left,
          initial.y + to.top - from.top,
        ),
      },
    ];
  },
  sideEffects: ({ active, dragOverlay }) => {
    active.node.dataset.returning = "";
    dragOverlay.node.dataset.returning = "";
    dragOverlay.node
      .querySelector(".card.drag-overlay")
      ?.removeAttribute("data-drop-target");
    return () => {
      active.node.style.transition = "none";
      delete active.node.dataset.returning;
      void active.node.offsetWidth;
      active.node.style.transition = "";
    };
  },
};
/** A column of the board, with the stage it stands for when the project has one. */
type Lane = BoardColumn & { stage?: FlowStage };
const edge = 112;
/** A stage's colour for what it holds, the accent when there is none. */
export const laneOf = (status: TaskStatus | undefined) =>
  status ? ({ "--lane": `var(--s-${status})` } as CSSProperties) : undefined;
// The bar to conclude appears when the drag starts, so rects are measured during the drag.
const measuring = { droppable: { strategy: MeasuringStrategy.Always } };

/**
 * A column per stage of the flow, each in the stored manual order, and the concluded tasks last
 * when given. While a card is dragged it leaves its place and a slot of the same height follows
 * the pointer between the other cards, so the slot is exactly where the card will land; outside
 * any column the slot returns to the card's original place. A card dropped on the done column, or
 * without one on the bar that rises at the bottom while dragging, is concluded.
 */
export function Board({
  tasks,
  previewLimit,
  stages = [],
  matches,
  allAreaNames = [],
  projectId: _projectId = "",
  branches = null,
  goals = [],
  landedId,
  selectedId,
  menuId,
  onMenu,
  onMove,
  onOpen,
  concluded,
  onArchive,
  onColumnMenu,
  columnMenuId,
  onNewTask,
  onEditFlow,
}: BoardProps) {
  const goalNames = useMemo(
    () => new Map(goals.map((goal) => [goal.id, goal.name])),
    [goals],
  );
  const [drag, setDrag] = useState<{
    task: Task;
    height: number;
    /** Where the pointer took the card, relative to its corner: the pivot of its tilt. */
    grab: { x: number; y: number } | null;
  } | null>(null);
  const [drop, setDrop] = useState<Drop | null>(null);
  // Set when a drop changes the card's place: the overlay must vanish instead of flying back.
  const [landing, setLanding] = useState(false);
  const [sourceOffscreen, setSourceOffscreen] = useState(false);
  const [waitingMove, setWaitingMove] = useState(false);
  const box = useRef<SVGSVGElement>(null);
  const zone = useRef<HTMLDivElement>(null);
  const [flight, setFlight] = useState<{ task: Task; rect: DOMRect } | null>(
    null,
  );
  const lastDrop = useRef(Number.NEGATIVE_INFINITY);
  const dropRef = useRef<Drop | null>(null);
  const pointer = useRef<{ x: number; y: number } | null>(null);
  /** Each column's scrolling body, which holds its cards. */
  const bodies = useRef(new Map<string, HTMLDivElement>());
  const droppedCard = useRef<{
    taskId: string;
    columnId: string;
    scrollTop: number;
    index: number;
    sameColumn: boolean;
  } | null>(null);
  const board = useRef<HTMLDivElement>(null);
  const collision: CollisionDetection = (args) => {
    const bounds = board.current?.getBoundingClientRect();
    const point = args.pointerCoordinates;
    // Columns beyond the board's visible edge can still report a hit while scrolling.
    if (bounds && point && (point.x < bounds.left || point.x >= bounds.right))
      return [];
    const hits = pointerWithin(args);
    const done = hits.find((hit) => hit.id === "done");
    return done ? [done] : hits;
  };
  const landingTarget = useRef<DOMRect | null>(null);
  const flyingCard = useRef<string | null>(null);
  const releasedTask = useRef<Task | null>(null);
  const dropScroll = useRef<Map<string, number> | null>(null);
  const moveAnimation = useMemo<DropAnimation>(
    () => ({
      duration: 220,
      easing: "cubic-bezier(.2,.8,.2,1)",
      keyframes: ({ active, dragOverlay, transform: { initial } }) => {
        const from = dragOverlay.node.getBoundingClientRect();
        const to = landingTarget.current ?? active.node.getBoundingClientRect();
        return [
          { transform: `translate3d(${initial.x}px, ${initial.y}px, 0)` },
          {
            transform: `translate3d(${initial.x + to.left - from.left}px, ${initial.y + to.top - from.top}px, 0)`,
          },
        ];
      },
      sideEffects: ({ active, dragOverlay }) => {
        const id = String(active.id);
        flyingCard.current = id;
        active.node.dataset.landing = "";
        dragOverlay.node.dataset.returning = "";
        const selector = `[data-task-id="${CSS.escape(id)}"]`;
        board.current
          ?.querySelectorAll<HTMLElement>(selector)
          .forEach((card) => {
            card.dataset.landing = "";
          });
        return () => {
          delete active.node.dataset.landing;
          board.current
            ?.querySelectorAll<HTMLElement>(selector)
            .forEach((card) => {
              delete card.dataset.landing;
            });
          if (flyingCard.current === id) flyingCard.current = null;
        };
      },
    }),
    [],
  );
  const reduceMotion = useReducedMotion();
  const tilt = useDragTilt(Boolean(drag), drag?.grab ?? null, reduceMotion);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
  );
  const columns = useMemo<Lane[]>(
    () =>
      laneSections(boardStatuses, stages, tasks).map((section) => ({
        id: section.id,
        name: section.stage
          ? stageName(section.stage)
          : statusTitle[section.status],
        status: section.status,
        stageId: section.stage?.id,
        stage: section.stage,
        tasks: section.tasks,
      })),
    [stages, tasks],
  );
  const columnOf = (task: Task) =>
    columns.find((column) => column.tasks.includes(task));
  useLayoutEffect(() => {
    const pending = droppedCard.current;
    if (!pending) return;
    const column = columns.find((item) => item.id === pending.columnId);
    const index = (column?.tasks ?? concluded ?? []).findIndex(
      (task) => task.id === pending.taskId,
    );
    if (index < 0 || (pending.sameColumn && index !== pending.index)) return;
    const body =
      pending.columnId === "done"
        ? board.current?.querySelector<HTMLElement>(".done-column .column-body")
        : bodies.current.get(pending.columnId);
    const card = body?.querySelector<HTMLElement>(
      `[data-task-id="${CSS.escape(pending.taskId)}"]`,
    );
    if (!body || !card) return;
    if (flyingCard.current === pending.taskId) card.dataset.landing = "";
    // The slot can disappear before an asynchronous move arrives; restore its viewport then.
    body.scrollTop = pending.scrollTop;
    const bounds = body.getBoundingClientRect();
    const rect = card.getBoundingClientRect();
    if (rect.height > body.clientHeight || rect.top < bounds.top)
      body.scrollTop += rect.top - bounds.top;
    else if (rect.bottom > bounds.bottom)
      body.scrollTop += rect.bottom - bounds.bottom;
    droppedCard.current = null;
  }, [columns, concluded]);
  const keyboard = useBoardKeyboard(columns, onMove);
  useBoardPan(board, Boolean(drag), () => {
    if (keyboard.move) keyboard.cancel();
  });
  const empty = Boolean(onNewTask) && !tasks.length && !concluded?.length;
  // A concluded card dragged out of the done column is reopened where it lands.
  const origin = !drag
    ? null
    : drag.task.status === "done"
      ? { columnId: "", status: drag.task.status, index: 0 }
      : (() => {
          const column = columnOf(drag.task);
          return {
            columnId: column?.id ?? "",
            status: drag.task.status,
            index: column?.tasks.findIndex((t) => t.id === drag.task.id) ?? 0,
          };
        })();
  const atOrigin =
    !drop ||
    !origin ||
    (drop.columnId === origin.columnId && drop.index === origin.index);
  const pendingDrop = droppedCard.current;
  const awaitingDrop =
    !drag &&
    waitingMove &&
    landing &&
    releasedTask.current &&
    pendingDrop &&
    columns
      .find((column) => column.id === pendingDrop.columnId)
      ?.tasks.findIndex((task) => task.id === pendingDrop.taskId) !==
      pendingDrop.index
      ? pendingDrop
      : null;
  function setDropTo(next: Drop | null) {
    const current = dropRef.current;
    if (current?.columnId === next?.columnId && current?.index === next?.index)
      return;
    dropScroll.current = new Map(
      [...bodies.current].map(([id, body]) => [id, body.scrollTop]),
    );
    dropRef.current = next;
    setDrop(next);
  }
  useLayoutEffect(() => {
    // Removing the slot and revealing the origin must not restore WebKit's old viewport.
    dropScroll.current?.forEach((top, id) => {
      const body = bodies.current.get(id);
      if (body && body.scrollTop !== top) body.scrollTop = top;
    });
    dropScroll.current = null;
  }, [drop]);
  useEffect(() => {
    document.documentElement.classList.toggle("is-dragging", Boolean(drag));
    // Sensor deltas include scroll compensation. Card hit testing needs the real pointer.
    const trackPointer = (event: PointerEvent) => {
      pointer.current = { x: event.clientX, y: event.clientY };
    };
    if (drag) window.addEventListener("pointermove", trackPointer, true);
    return () => {
      document.documentElement.classList.remove("is-dragging");
      window.removeEventListener("pointermove", trackPointer, true);
    };
  }, [drag]);
  // Long columns scroll by themselves while the pointer rests near their top or bottom edge, and
  // the board near its sides, faster the closer the pointer gets.
  useEffect(() => {
    if (!drag) return;
    let frame = 0;
    let lastTick = performance.now();
    const tick = (now: number) => {
      const elapsed = Math.min(32, now - lastTick) / 1000;
      lastTick = now;
      const point = pointer.current;
      const node = board.current;
      if (point && node) {
        const rect = node.getBoundingClientRect();
        const columnBounds = node
          .querySelector(".column")
          ?.getBoundingClientRect();
        const withinColumns =
          columnBounds &&
          point.y >= columnBounds.top &&
          point.y <= columnBounds.bottom;
        const reach = Math.min(140, rect.width * 0.15);
        const left = point.x - rect.left;
        const right = rect.right - point.x;
        const pace = (gap: number) =>
          Math.ceil((Math.min(reach, reach - gap) / reach) * 28);
        if (withinColumns && left < reach) node.scrollLeft -= pace(left);
        else if (withinColumns && right < reach) node.scrollLeft += pace(right);
      }
      const id = dropRef.current?.columnId;
      const body = id ? bodies.current.get(id) : undefined;
      if (point && body && id) {
        const rect = (body.parentElement ?? body).getBoundingClientRect();
        // The bar to conclude covers the end of the column, so scrolling starts above it.
        const bottom = Math.min(
          rect.bottom,
          zone.current?.getBoundingClientRect().top ?? rect.bottom,
        );
        const inside =
          point.x >= rect.left &&
          point.x <= rect.right &&
          point.y >= rect.top &&
          point.y <= bottom;
        const up = point.y - rect.top;
        const down = bottom - point.y;
        const reach = Math.min(edge, (bottom - rect.top) / 3);
        const pace = (distance: number) =>
          1500 * Math.pow(Math.max(0, Math.min(1, 1 - distance / reach)), 1.5);
        const speed =
          inside && up < reach
            ? -pace(up)
            : inside && down < reach
              ? pace(down)
              : 0;
        if (speed) {
          const before = body.scrollTop;
          body.scrollTop += speed * elapsed;
          if (body.scrollTop !== before) locate(id);
        }
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [drag]);
  /** Insert before or after the visible midpoint of each card, using the pointer itself. */
  function locate(id: string | null) {
    const point = pointer.current;
    const dragged = drag?.task;
    if (!id || !point || !dragged || !origin) {
      setDropTo(origin);
      return;
    }
    if (id === "done") {
      setDropTo({ columnId: "", status: "done", index: 0 });
      return;
    }
    const column = columns.find((item) => item.id === id);
    const body = bodies.current.get(id);
    if (!column || !body) return;
    const cards = [
      ...body.querySelectorAll<HTMLElement>(".card[data-task-id]"),
    ].filter((card) => card.dataset.taskId !== dragged.id);
    let index = 0;
    cards.forEach((card, i) => {
      const rect = card.getBoundingClientRect();
      if (rect.top + rect.height / 2 < point.y) index = i + 1;
    });
    setDropTo({ columnId: id, status: column.status, index });
  }
  function track(event: DragMoveEvent) {
    const start = event.activatorEvent as PointerEvent | null;
    if (!pointer.current && start && "clientX" in start)
      pointer.current = {
        x: start.clientX + event.delta.x,
        y: start.clientY + event.delta.y,
      };
    locate((event.over?.id as string | undefined) ?? null);
  }
  function finish() {
    const viewport = board.current?.getBoundingClientRect();
    const source =
      drag &&
      board.current
        ?.querySelector(`[data-task-id="${CSS.escape(drag.task.id)}"]`)
        ?.getBoundingClientRect();
    // dnd-kit scrolls the source into view before running a drop animation.
    setSourceOffscreen(
      Boolean(
        viewport &&
        source &&
        (source.right <= viewport.left ||
          source.left >= viewport.right ||
          source.bottom <= viewport.top ||
          source.top >= viewport.bottom),
      ),
    );
    setDrag(null);
    setDropTo(null);
    pointer.current = null;
    lastDrop.current = performance.now();
  }
  const end = () => {
    const task = drag?.task;
    const target = dropRef.current;
    const moved = Boolean(task && target && !atOrigin);
    landingTarget.current = moved
      ? (board.current
          ?.querySelector<HTMLElement>(".drop-slot")
          ?.getBoundingClientRect() ?? null)
      : null;
    if (task && target && moved) {
      const columnId = target.status === "done" ? "done" : target.columnId;
      const body =
        columnId === "done"
          ? board.current?.querySelector<HTMLElement>(
              ".done-column .column-body",
            )
          : bodies.current.get(columnId);
      if (body && columnId === "done" && concluded) {
        const rect = body.getBoundingClientRect();
        const style = getComputedStyle(body);
        landingTarget.current = new DOMRect(
          rect.left + parseFloat(style.paddingLeft),
          rect.top + parseFloat(style.paddingTop),
        );
      }
      if (body)
        droppedCard.current = {
          taskId: task.id,
          columnId,
          scrollTop: body.scrollTop,
          index: target.index,
          sameColumn: origin?.columnId === columnId,
        };
    }
    releasedTask.current = moved ? (task ?? null) : null;
    finish();
    setLanding(moved);
    setWaitingMove(moved);
    if (!task || !target || !moved) return;
    if (target.status === "done") {
      // Into the box of the bar; the done column takes the card in place instead.
      const overlay = document.querySelector(".card.drag-overlay");
      if (overlay && !concluded)
        setFlight({ task, rect: overlay.getBoundingClientRect() });
      onMove(task.id, "done", null);
      return;
    }
    const column = columns.find((item) => item.id === target.columnId);
    const others = (column?.tasks ?? []).filter((t) => t.id !== task.id);
    const confirmation = onMove(
      task.id,
      target.status,
      others[target.index - 1]?.id ?? null,
      column?.stageId,
    );
    if (confirmation) {
      const settled = () => {
        if (releasedTask.current?.id === task.id) setWaitingMove(false);
      };
      void confirmation.then(settled, settled);
    }
  };
  const open = (task: Task) => {
    // A pointer released over the card right after a drag must not open it.
    if (performance.now() - lastDrop.current < 250) return;
    keyboard.cancel();
    onOpen(task);
  };
  return (
    <AreaNamesContext.Provider value={allAreaNames}>
      <BranchesContext.Provider value={branches}>
        <GoalNamesContext.Provider value={goalNames}>
          <DndContext
            sensors={sensors}
            collisionDetection={collision}
            measuring={measuring}
            autoScroll={false}
            accessibility={{
              screenReaderInstructions: {
                draggable: t(
                  "Press Space to move the task. Use the left and right arrows to change column, up and down to choose the position, Space to drop and Esc to cancel. Press Enter to open the details.",
                ),
              },
            }}
            onDragStart={({ active, activatorEvent }) => {
              landingTarget.current = null;
              droppedCard.current = null;
              releasedTask.current = null;
              keyboard.cancel();
              setLanding(false);
              setSourceOffscreen(false);
              const task =
                tasks.find((item) => item.id === active.id) ??
                concluded?.find((item) => item.id === active.id);
              if (!task) return;
              const rect = active.rect.current.initial;
              setDrag({
                task,
                height: rect?.height ?? 64,
                grab:
                  rect && activatorEvent && "clientX" in activatorEvent
                    ? {
                        x: (activatorEvent as PointerEvent).clientX - rect.left,
                        y: (activatorEvent as PointerEvent).clientY - rect.top,
                      }
                    : null,
              });
              const column = columnOf(task);
              setDropTo(
                task.status === "done" || !column
                  ? { columnId: "", status: "done", index: 0 }
                  : {
                      columnId: column.id,
                      status: task.status,
                      index: column.tasks.findIndex((t) => t.id === task.id),
                    },
              );
            }}
            onDragMove={track}
            onDragOver={track}
            onDragCancel={finish}
            onDragEnd={end}
          >
            <div className="board-area">
              <div
                ref={board}
                className={`board scroll ${drag ? "dragging" : ""} ${empty ? "empty" : ""}`}
              >
                {columns.map((column) => {
                  const preview =
                    keyboard.move?.column === column.id ? keyboard.move : null;
                  return (
                    <Column
                      key={column.id}
                      column={column}
                      previewLimit={previewLimit}
                      matches={matches}
                      bodyRef={(node) => {
                        if (node) bodies.current.set(column.id, node);
                        else bodies.current.delete(column.id);
                      }}
                      draggedId={drag?.task.id}
                      settlingId={landing ? releasedTask.current?.id : null}
                      slot={
                        drag && drop && !atOrigin && drop.columnId === column.id
                          ? { index: drop.index, task: drag.task }
                          : awaitingDrop?.columnId === column.id &&
                              releasedTask.current
                            ? {
                                index: awaitingDrop.index,
                                task: releasedTask.current,
                              }
                            : undefined
                      }
                      target={
                        (drag &&
                          drop &&
                          drop.columnId === column.id &&
                          !atOrigin) ||
                        Boolean(preview && keyboard.changed)
                      }
                      keyboardSlot={
                        preview && keyboard.changed && keyboard.task
                          ? { index: preview.index, task: keyboard.task }
                          : undefined
                      }
                      empty={empty}
                      reduceMotion={reduceMotion}
                      keyboardId={keyboard.move?.taskId}
                      landedId={landedId}
                      selectedId={selectedId}
                      menuId={menuId}
                      onMenu={drag ? undefined : onMenu}
                      onColumnMenu={onColumnMenu}
                      columnMenuId={columnMenuId}
                      onKeyboard={keyboard.handle}
                      onOpen={open}
                    />
                  );
                })}
                {concluded && (
                  <DoneColumn
                    tasks={concluded}
                    previewLimit={previewLimit}
                    over={Boolean(drag) && drop?.status === "done"}
                    landedId={landedId}
                    selectedId={selectedId}
                    menuId={menuId}
                    onMenu={drag ? undefined : onMenu}
                    onOpen={open}
                    onArchive={onArchive}
                  />
                )}
              </div>
              {empty && (
                <div className="board-empty">
                  <h2>{t("No tasks in this project")}</h2>
                  <p>
                    {t(
                      "Create the first task and choose who holds it. The columns follow the project's flow.",
                    )}
                  </p>
                  <div className="board-empty-actions">
                    <button
                      type="button"
                      className="button primary"
                      aria-keyshortcuts={ariaKeys(shortcuts.newTask)}
                      onClick={onNewTask}
                    >
                      <span className="button-label">{t("New task")}</span>
                      <kbd aria-hidden="true">
                        {shortcutLabel(shortcuts.newTask)}
                      </kbd>
                    </button>
                    {onEditFlow && (
                      <button
                        type="button"
                        className="button"
                        onClick={onEditFlow}
                      >
                        <span className="button-label">
                          {t("Edit the flow")}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              )}
              {!concluded && (
                <ConcludeZone
                  zoneRef={zone}
                  boxRef={box}
                  active={Boolean(drag)}
                  over={drop?.status === "done"}
                  receiving={Boolean(flight)}
                />
              )}
            </div>
            <span className="sr-only" role="status">
              {keyboard.announcement}
            </span>
            <DragOverlay
              style={{ pointerEvents: "none" }}
              dropAnimation={
                reduceMotion || sourceOffscreen
                  ? null
                  : landing
                    ? landingTarget.current
                      ? moveAnimation
                      : null
                    : returnAnimation
              }
            >
              {drag && (
                <div
                  className="card drag-overlay"
                  ref={tilt}
                  style={laneOf(drop?.status ?? drag.task.status)}
                  data-drop-target={
                    drop && drop.columnId !== origin?.columnId ? "" : undefined
                  }
                >
                  <TaskCardContent task={drag.task} />
                </div>
              )}
            </DragOverlay>
          </DndContext>
          {flight && (
            <ArchiveFlight
              key={flight.task.id}
              rect={flight.rect}
              box={box}
              reduceMotion={reduceMotion}
              onDone={() => setFlight(null)}
            >
              <TaskCardContent task={flight.task} />
            </ArchiveFlight>
          )}
        </GoalNamesContext.Provider>
      </BranchesContext.Provider>
    </AreaNamesContext.Provider>
  );
}

function Column({
  column,
  previewLimit,
  matches,
  bodyRef,
  draggedId,
  settlingId,
  slot,
  target,
  keyboardSlot,
  empty,
  reduceMotion,
  keyboardId,
  landedId,
  selectedId,
  menuId,
  onMenu,
  onColumnMenu,
  columnMenuId,
  onKeyboard,
  onOpen,
}: {
  column: Lane;
  previewLimit?: number;
  matches?: (task: Task) => boolean;
  bodyRef: (node: HTMLDivElement | null) => void;
  draggedId?: string;
  settlingId?: string | null;
  /** Pointer drag away from the card's original place. */
  slot?: { index: number; task: Task };
  target: boolean;
  /** Keyboard move: a preview of the card where Space would drop it. */
  keyboardSlot?: { index: number; task: Task };
  /** No task in the project yet: faint blocks stand for the cards to come. */
  empty: boolean;
  reduceMotion: boolean;
  keyboardId?: string;
  landedId?: string | null;
  selectedId?: string | null;
  menuId?: string | null;
  onMenu?: (request: MenuRequest) => void;
  onColumnMenu?: (stage: FlowStage, trigger: HTMLElement) => void;
  columnMenuId?: string | null;
  onKeyboard: (task: Task, event: KeyboardEvent<HTMLDivElement>) => boolean;
  onOpen: (task: Task) => void;
}) {
  const { setNodeRef } = useDroppable({ id: column.id });
  const [limit, setLimit] = useState(columnPageSize);
  const showMore = () => setLimit((value) => value + columnPageSize);
  const slotRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => attachScrollFade(listRef.current), []);
  const positions = useRef(new Map<string, number>());
  const shifts = useRef(new Map<HTMLElement, Animation>());
  useLayoutEffect(() => {
    if (previewLimit !== undefined) return;
    const next = new Map<string, number>();
    listRef.current
      ?.querySelectorAll<HTMLElement>(".card[data-task-id]")
      .forEach((node) => {
        if (node.classList.contains("drag-hidden")) return;
        const id = node.dataset.taskId!;
        if (id === draggedId || id === settlingId) return;
        const top = node.offsetTop;
        next.set(id, top);
        const previous = positions.current.get(id);
        if (previous === undefined || previous === top) return;
        const running = shifts.current.get(node);
        const currentShift = running
          ? new DOMMatrix(getComputedStyle(node).transform).m42
          : 0;
        running?.cancel();
        if (!reduceMotion) {
          const animation = node.animate(
            [
              { transform: `translateY(${previous - top + currentShift}px)` },
              { transform: "translateY(0)" },
            ],
            { duration: 220, easing: "cubic-bezier(.2,.8,.2,1)" },
          );
          shifts.current.set(node, animation);
          void animation.finished.then(
            () => {
              if (shifts.current.get(node) === animation)
                shifts.current.delete(node);
            },
            () => {},
          );
        }
      });
    positions.current = next;
  });
  useEffect(
    () => () => {
      shifts.current.forEach((animation) => animation.cancel());
    },
    [],
  );
  useEffect(() => {
    if (keyboardSlot)
      slotRef.current?.scrollIntoView({
        block: "nearest",
        inline: "nearest",
        behavior: reduceMotion ? "auto" : "smooth",
      });
  }, [keyboardSlot?.index, keyboardSlot?.task.id, reduceMotion]);
  const card = (
    task: Task,
    state: "hidden" | "origin" | null = null,
    order?: number,
  ) => (
    <TaskCard
      key={task.id}
      task={task}
      order={order}
      hidden={state === "hidden"}
      dimmed={matches ? !matches(task) : false}
      landed={landedId === task.id}
      selected={selectedId === task.id}
      menuOpen={menuId === task.id}
      onMenu={onMenu}
      keyboardActive={keyboardId === task.id || state === "origin"}
      onKeyboardKey={(event) => onKeyboard(task, event)}
      onOpen={() => onOpen(task)}
    />
  );
  const { tasks, stage, status } = column;
  const needed = Math.max(
    slot ? slot.index + 2 : 0,
    keyboardSlot ? keyboardSlot.index + 2 : 0,
    tasks.findIndex((task) => task.id === (landedId ?? selectedId)) + 1,
  );
  const shown = matches ? tasks.filter(matches).length : tasks.length;
  const shownTasks = tasks.slice(
    0,
    previewLimit ??
      (shown === tasks.length ? Math.max(needed, limit) : tasks.length),
  );
  const more = previewLimit === undefined && shownTasks.length < tasks.length;
  const dragged = draggedId
    ? tasks.find((task) => task.id === draggedId)
    : undefined;
  let nodes: ReactNode[];
  if (slot) {
    // The dragged card leaves the list (it stays mounted, hidden, for dnd-kit) and the slot takes
    // its index among the other cards. The slot keeps one place in the DOM and moves with CSS
    // `order`: reinserting it would restart its opening animation and make the cards below jump.
    nodes = [
      <div
        key="slot"
        className="card drop-slot pointer-slot"
        style={{ order: slot.index }}
        aria-hidden="true"
      >
        <TaskCardContent task={{ ...slot.task, status }} />
      </div>,
      ...shownTasks
        .filter((task) => task !== dragged)
        .map((task, i) => card(task, null, i < slot.index ? i : i + 1)),
    ];
    if (dragged) nodes.push(card(dragged, "hidden"));
  } else {
    // At its original place the dragged card doubles as the slot.
    nodes = shownTasks.map((task) =>
      card(task, task === dragged ? "origin" : null),
    );
    if (keyboardSlot) {
      // The preview index counts the other cards; the moved card keeps its place as an outline.
      const others = tasks.filter((task) => task.id !== keyboardSlot.task.id);
      const before = others[keyboardSlot.index];
      const at = before ? tasks.indexOf(before) : tasks.length;
      nodes.splice(
        at,
        0,
        <div
          key="preview"
          ref={slotRef}
          className="drop-slot with-preview"
          aria-hidden="true"
        >
          <TaskCardContent task={keyboardSlot.task} />
        </div>,
      );
    }
  }
  return (
    <section
      ref={setNodeRef}
      className={`column ${target ? "drop-target" : ""}`}
      style={laneOf(status)}
      aria-label={column.name}
      data-status={status}
    >
      <header className="column-head">
        <StatusIcon status={status} />
        <h2 className="name">{column.name}</h2>
        <span
          className="count"
          aria-label={taskCountLabel(tasks.length)}
          data-filtered={shown !== tasks.length ? "" : undefined}
        >
          <RollingCount value={shown} />
          {shown !== tasks.length && (
            <>
              {" "}
              {t("of")} <RollingCount value={tasks.length} />
            </>
          )}
        </span>
        {stage && onColumnMenu && (
          <button
            type="button"
            className="column-more icon-button small"
            disabled={Boolean(draggedId)}
            aria-label={t("Options for {0}", [column.name])}
            aria-haspopup="menu"
            aria-expanded={columnMenuId === stage.id}
            onClick={(event) => onColumnMenu(stage, event.currentTarget)}
          >
            <Icon name="more" size={14} />
          </button>
        )}
      </header>
      <div
        ref={(node) => {
          listRef.current = node;
          bodyRef(node);
        }}
        className="column-body scroll"
        onScroll={
          more
            ? (event) => {
                const { scrollHeight, scrollTop, clientHeight } =
                  event.currentTarget;
                if (scrollHeight - scrollTop - clientHeight < 240) showMore();
              }
            : undefined
        }
      >
        {nodes}
        {more && !slot && (
          <button className="button small" type="button" onClick={showMore}>
            {t("Show more")}
          </button>
        )}
        {empty && (
          <>
            <i className="card-ghost" aria-hidden="true" />
            <i className="card-ghost" aria-hidden="true" />
          </>
        )}
      </div>
    </section>
  );
}

/** Past this many, the column sends to the Archive for the rest. */
export const doneShown = 30;

/**
 * The concluded tasks in the board's last column: quiet cards that open the task where it is. A
 * card dropped on it is concluded, in place of the bar that rises below. The Archive keeps them all.
 */
function DoneColumn({
  tasks,
  previewLimit,
  over,
  landedId,
  selectedId,
  menuId,
  onMenu,
  onOpen,
  onArchive,
}: {
  tasks: Task[];
  previewLimit?: number;
  over: boolean;
  landedId?: string | null;
  selectedId?: string | null;
  menuId?: string | null;
  onMenu?: (request: MenuRequest) => void;
  onOpen: (task: Task) => void;
  onArchive?: () => void;
}) {
  const title = t("Delivered|tasks");
  const { setNodeRef } = useDroppable({ id: "done" });
  return (
    <section
      ref={setNodeRef}
      className={`column done-column ${over ? "drop-target" : ""}`}
      style={laneOf("done")}
      aria-label={title}
    >
      <header className="column-head">
        <StatusIcon status="done" />
        <h2 className="name">{title}</h2>
        <span className="count" aria-label={taskCountLabel(tasks.length)}>
          <RollingCount value={tasks.length} />
        </span>
      </header>
      <div ref={attachScrollFade} className="column-body scroll">
        {tasks.slice(0, previewLimit ?? doneShown).map((task) => (
          <TaskCard
            key={task.id}
            task={task}
            landed={landedId === task.id}
            selected={selectedId === task.id}
            menuOpen={menuId === task.id}
            onMenu={onMenu}
            onOpen={() => onOpen(task)}
          />
        ))}
        {tasks.length > doneShown && onArchive && (
          <button type="button" className="done-more" onClick={onArchive}>
            <span className="button-label">
              {t("See all {0} in the Archive", [tasks.length])}
            </span>
          </button>
        )}
      </div>
    </section>
  );
}

/**
 * The dashed bar that rises at the bottom of the board while a card is dragged, with a box: a
 * card dropped there is concluded and goes into the box, whose lid opens while the card is over
 * it. It stays up until the card is inside.
 */
export function ConcludeZone({
  zoneRef,
  boxRef,
  active,
  over,
  receiving,
}: {
  zoneRef: RefObject<HTMLDivElement | null>;
  boxRef: RefObject<SVGSVGElement | null>;
  active: boolean;
  over: boolean;
  receiving: boolean;
}) {
  const { setNodeRef } = useDroppable({ id: "done", disabled: !active });
  return (
    <div
      ref={(node) => {
        setNodeRef(node);
        zoneRef.current = node;
      }}
      className={`conclude-zone ${active || receiving ? "shown" : ""} ${over || receiving ? "open" : ""}`}
      aria-hidden={!active}
    >
      <svg
        ref={boxRef}
        className="conclude-box"
        width="33"
        height="30"
        viewBox="0 0 44 40"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M6 16h32v18a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3z" />
        <path d="M17 23h10" strokeLinecap="round" />
        <path className="lid" d="M3 9.5h38v6.5H3z" />
      </svg>
      <span>{t("Drop to conclude")}</span>
    </div>
  );
}

/**
 * The concluded card (or list row) shrinks and drops into the box, whose lid then closes with a
 * small bounce, and Archive in the sidebar lights up once. With reduced motion it is simply gone.
 */
export function ArchiveFlight({
  className = "card",
  children,
  rect,
  box,
  reduceMotion,
  onDone,
}: {
  /** The dragged copy's own classes, so the flying one looks the same. */
  className?: string;
  children: ReactNode;
  rect: DOMRect;
  box: RefObject<SVGSVGElement | null>;
  reduceMotion: boolean;
  onDone: () => void;
}) {
  const node = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const flash = (element: Element | null | undefined, name: string) => {
      if (!element) return;
      element.classList.remove(name);
      void (element as HTMLElement).getBoundingClientRect();
      element.classList.add(name);
      element.addEventListener(
        "animationend",
        () => element.classList.remove(name),
        { once: true },
      );
    };
    const land = () => {
      flash(box.current, "received");
      flash(document.querySelector('[data-nav="archive"]'), "received");
      onDone();
    };
    const to = box.current?.getBoundingClientRect();
    if (reduceMotion || !node.current || !to) {
      land();
      return;
    }
    const x = to.left + to.width / 2 - (rect.left + rect.width / 2);
    const y = to.top + to.height / 2 - (rect.top + rect.height / 2);
    const animation = node.current.animate(
      [
        { transform: "rotate(1.2deg) scale(1.02)", opacity: 1 },
        {
          transform: `translate(${x}px, ${y - 46}px) scale(0.22)`,
          opacity: 1,
          offset: 0.6,
        },
        {
          transform: `translate(${x}px, ${y + 4}px) scale(0.1)`,
          opacity: 0,
        },
      ],
      { duration: 520, easing: "cubic-bezier(.4,0,.6,1)", fill: "forwards" },
    );
    animation.onfinish = land;
    return () => animation.cancel();
  }, []);
  return (
    <div
      ref={node}
      className={`${className} drag-overlay archive-flight`}
      style={{
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
      }}
      aria-hidden="true"
    >
      {children}
    </div>
  );
}
