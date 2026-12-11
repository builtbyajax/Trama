// @vitest-environment jsdom
import { useRef } from "react";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useBoardPan } from "./useBoardPan";

function Example({
  disabled = false,
  start = () => {},
}: {
  disabled?: boolean;
  start?: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useBoardPan(ref, disabled, start);
  return (
    <div ref={ref} data-testid="board">
      <div className="column">
        <div className="card" tabIndex={0}>
          Task
        </div>
        <input />
      </div>
    </div>
  );
}
const frames = new Map<number, FrameRequestCallback>();
let frameId = 0;
const flushFrame = () => {
  const pending = [...frames.values()];
  frames.clear();
  act(() => pending.forEach((callback) => callback(performance.now())));
};
beforeEach(() => {
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    frames.set(++frameId, callback);
    return frameId;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
});
function setup(disabled = false) {
  const start = vi.fn();
  const result = render(<Example disabled={disabled} start={start} />);
  const board = result.getByTestId("board");
  Object.assign(board, { scrollTo: vi.fn() });
  board.scrollLeft = 60;
  return { ...result, board, start };
}
const pointer = (node: Element, type: string, x: number, pointerId = 1) => {
  const event = new MouseEvent(type, {
    clientX: x,
    button: 0,
    buttons: type === "pointerup" ? 0 : 1,
    bubbles: true,
    cancelable: true,
  });
  Object.defineProperties(event, {
    pointerId: { value: pointerId },
    pointerType: { value: "mouse" },
  });
  fireEvent(node, event);
  if (type === "pointermove") flushFrame();
};
afterEach(() => {
  cleanup();
  frames.clear();
  vi.unstubAllGlobals();
});
it("handles Space+drag before the card, scrolls horizontally and suppresses the click", () => {
  const { board, start } = setup();
  const card = board.querySelector(".card")!;
  const down = vi.fn();
  const click = vi.fn();
  card.addEventListener("pointerdown", down);
  card.addEventListener("click", click);
  fireEvent.keyDown(document.body, { code: "Space" });
  pointer(card, "pointerdown", 200);
  pointer(board, "pointermove", 100);
  expect(board.scrollTo).toHaveBeenCalledWith({
    left: 160,
    behavior: "instant",
  });
  expect(start).toHaveBeenCalledOnce();
  expect(down).not.toHaveBeenCalled();
  pointer(board, "pointerup", 100);
  fireEvent.click(card, { detail: 1 });
  expect(click).not.toHaveBeenCalled();
  fireEvent.keyUp(document.body, { code: "Space" });
  expect(board.dataset.spacePan).toBeUndefined();
  pointer(card, "pointerdown", 200);
  expect(down).toHaveBeenCalledOnce();
});
it("stops when Space is released or the window loses focus", () => {
  const { board } = setup();
  fireEvent.keyDown(document.body, { code: "Space" });
  pointer(board, "pointerdown", 200);
  fireEvent.keyUp(document.body, { code: "Space" });
  pointer(board, "pointermove", 100);
  expect(board.scrollTo).not.toHaveBeenCalled();
  fireEvent.keyDown(document.body, { code: "Space" });
  pointer(board, "pointerdown", 200);
  fireEvent.blur(window);
  pointer(board, "pointermove", 100);
  expect(board.scrollTo).not.toHaveBeenCalled();
  expect(board.dataset.spacePan).toBeUndefined();
});
it("leaves spaces in text fields and an active card drag alone", () => {
  const { board, unmount } = setup();
  fireEvent.keyDown(board.querySelector("input")!, { code: "Space" });
  pointer(board, "pointerdown", 200);
  expect(board.dataset.spacePan).toBeUndefined();
  unmount();
  const disabled = setup(true);
  fireEvent.keyDown(document.body, { code: "Space" });
  pointer(disabled.board, "pointerdown", 200);
  expect(disabled.start).not.toHaveBeenCalled();
});

it("keeps one global drag cursor through Space repeats and clears it on release", () => {
  const { board } = setup();
  const card = board.querySelector(".card")!;
  const keys = vi.fn();
  card.addEventListener("keydown", keys);
  fireEvent.keyDown(card, { code: "Space" });
  pointer(card, "pointerdown", 200);
  expect(document.documentElement.classList.contains("is-panning")).toBe(true);
  fireEvent.keyDown(card, { code: "Space", repeat: true });
  fireEvent.keyDown(card, { code: "Space", repeat: true });
  expect(keys).toHaveBeenCalledOnce();
  expect(board.dataset.spacePan).toBe("active");
  expect(document.documentElement.classList.contains("is-panning")).toBe(true);
  pointer(board, "pointerup", 100);
  expect(document.documentElement.classList.contains("is-panning")).toBe(false);
  expect(board.dataset.spacePan).toBe("ready");
  fireEvent.keyUp(card, { code: "Space" });
  expect(board.dataset.spacePan).toBeUndefined();
});

it("does not depend on pointer capture while panning", () => {
  const { board } = setup();
  const card = board.querySelector(".card")!;
  fireEvent.keyDown(document.body, { code: "Space" });
  pointer(board, "pointerdown", 200);
  pointer(card, "lostpointercapture", 200);
  pointer(board, "lostpointercapture", 200, 2);
  expect(board.dataset.spacePan).toBe("active");
  expect(document.documentElement.classList.contains("is-panning")).toBe(true);
  pointer(board, "pointermove", 100);
  expect(board.scrollTo).toHaveBeenCalledOnce();
  pointer(board, "lostpointercapture", 100);
  expect(board.dataset.spacePan).toBe("active");
  pointer(board, "pointerup", 100);
  expect(board.dataset.spacePan).toBe("ready");
  expect(document.documentElement.classList.contains("is-panning")).toBe(false);
});

it("keeps a rendered hand visible from Space down until release, even without mouse movement", () => {
  const { board, unmount } = setup();
  board.getBoundingClientRect = () =>
    ({ left: 0, top: 0, right: 400, bottom: 200 }) as DOMRect;
  pointer(board, "pointermove", 180);
  fireEvent.keyDown(document.body, { code: "Space" });
  const hand = document.querySelector<SVGElement>(".board-pan-cursor")!;
  expect(hand.dataset.state).toBe("ready");
  fireEvent.keyDown(document.body, { code: "Space", repeat: true });
  expect(document.querySelector(".board-pan-cursor")).toBe(hand);
  pointer(board, "pointerdown", 180);
  expect(hand.dataset.state).toBe("active");
  pointer(board, "pointermove", 80);
  expect(hand.style.transform).toContain("71px");
  fireEvent.blur(window);
  expect(document.querySelector(".board-pan-cursor")).toBeNull();
  fireEvent.keyDown(document.body, { code: "Space" });
  expect(document.querySelector(".board-pan-cursor")).toBeTruthy();
  unmount();
  expect(document.querySelector(".board-pan-cursor")).toBeNull();
});

it("uses the normal cursor outside columns, including during a pan", () => {
  const { board } = setup();
  board.getBoundingClientRect = () =>
    ({ left: 50, top: 0, right: 300, bottom: 200 }) as DOMRect;
  pointer(board, "pointermove", 180);
  fireEvent.keyDown(document.body, { code: "Space" });
  pointer(board, "pointerdown", 180);
  expect(document.querySelector(".board-pan-cursor")).toBeTruthy();
  pointer(board, "pointermove", 350);
  expect(
    document.querySelector<SVGElement>(".board-pan-cursor")!.style.visibility,
  ).toBe("hidden");
  expect(board.dataset.spacePan).toBe("active");
  pointer(board, "pointermove", 180);
  expect(
    document.querySelector<SVGElement>(".board-pan-cursor")!.dataset.state,
  ).toBe("active");
  fireEvent.keyUp(document.body, { code: "Space" });
});

it("removes the drawn cursor immediately when Space is released", () => {
  const { board } = setup();
  board.getBoundingClientRect = () =>
    ({ left: 0, top: 0, right: 400, bottom: 200 }) as DOMRect;
  pointer(board, "pointermove", 180);
  fireEvent.keyDown(document.body, { code: "Space" });
  expect(document.querySelector(".board-pan-cursor")).toBeTruthy();
  fireEvent.keyUp(document.body, { code: "Space" });
  expect(document.querySelector(".board-pan-cursor")).toBeNull();
  expect(document.querySelector(".board-pan-surface")).toBeNull();
  expect(board.dataset.spacePan).toBeUndefined();
  expect(document.documentElement.classList.contains("is-panning")).toBe(false);
  pointer(board, "pointermove", 181);
  expect(document.querySelector(".board-pan-cursor")).toBeNull();
});

it("keeps the same hand between columns and ignores internal pointerout events", () => {
  const { board } = setup();
  board.getBoundingClientRect = () =>
    ({ left: 0, top: 50, right: 400, bottom: 300 }) as DOMRect;
  const move = (x: number, y: number) => {
    fireEvent.pointerMove(window, {
      pointerType: "mouse",
      clientX: x,
      clientY: y,
    });
    flushFrame();
  };
  move(100, 100);
  fireEvent.keyDown(document.body, { code: "Space" });
  const cursor = document.querySelector(".board-pan-cursor");
  expect(cursor).toBeTruthy();
  move(154, 100);
  expect(document.querySelector(".board-pan-cursor")).toBe(cursor);
  fireEvent.pointerOut(board, {
    relatedTarget: null,
    clientX: 154,
    clientY: 100,
  });
  expect(document.querySelector(".board-pan-cursor")).toBe(cursor);
  move(154, 49);
  expect(
    document.querySelector<SVGElement>(".board-pan-cursor")!.style.visibility,
  ).toBe("hidden");
  move(154, 51);
  expect(document.querySelector(".board-pan-cursor")).toBe(cursor);
  fireEvent.keyUp(document.body, { code: "Space" });
});

it("coalesces movement into one frame without remeasuring layout or replacing cursor nodes", () => {
  const { board } = setup();
  board.getBoundingClientRect = vi.fn(
    () => ({ left: 0, top: 0, right: 400, bottom: 200 }) as DOMRect,
  );
  pointer(board, "pointermove", 180);
  fireEvent.keyDown(document.body, { code: "Space" });
  pointer(board, "pointerdown", 180);
  vi.mocked(board.getBoundingClientRect).mockClear();
  const cursor = document.querySelector(".board-pan-cursor");
  for (let i = 0; i < 500; i++)
    fireEvent.pointerMove(board, {
      pointerId: 1,
      pointerType: "mouse",
      buttons: 1,
      clientX: i % 150,
      clientY: 50,
    });
  expect(board.scrollTo).not.toHaveBeenCalled();
  expect(frames.size).toBe(1);
  flushFrame();
  expect(board.scrollTo).toHaveBeenCalledOnce();
  expect(board.getBoundingClientRect).not.toHaveBeenCalled();
  expect(document.querySelector(".board-pan-cursor")).toBe(cursor);
  expect(frames.size).toBe(0);
  fireEvent.keyUp(document.body, { code: "Space" });
  expect(frames.size).toBe(0);
});

it("switches visibility at the boundary before the animation frame, including rapid crossings", () => {
  const { board } = setup();
  board.getBoundingClientRect = vi.fn(
    () => ({ left: 0, top: 50, right: 400, bottom: 300 }) as DOMRect,
  );
  fireEvent.pointerMove(window, {
    pointerType: "mouse",
    clientX: 100,
    clientY: 100,
  });
  fireEvent.keyDown(document.body, { code: "Space" });
  const cursor = document.querySelector<SVGElement>(".board-pan-cursor")!;
  vi.mocked(board.getBoundingClientRect).mockClear();
  for (let i = 0; i < 20; i++) {
    fireEvent.pointerMove(window, {
      pointerType: "mouse",
      clientX: 100,
      clientY: 49,
    });
    expect(cursor.style.visibility).toBe("hidden");
    fireEvent.pointerMove(window, {
      pointerType: "mouse",
      clientX: 100,
      clientY: 51,
    });
    expect(cursor.style.visibility).toBe("visible");
    expect(cursor.style.transform).toContain("43px");
  }
  expect(frames.size).toBe(1);
  expect(board.getBoundingClientRect).not.toHaveBeenCalled();
  flushFrame();
  expect(cursor.style.visibility).toBe("visible");
});
