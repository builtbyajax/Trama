import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";

/** Space temporarily turns a pointer gesture into horizontal scrolling, before card sensors run. */
export function useBoardPan(
  board: RefObject<HTMLDivElement | null>,
  disabled: boolean,
  onStart: () => void,
) {
  const start = useRef(onStart);
  useLayoutEffect(() => {
    start.current = onStart;
  }, [onStart]);
  useEffect(() => {
    const node = board.current;
    if (!node || disabled) return;
    let held = false;
    let gesture: { pointer: number; x: number; scroll: number } | null = null;
    let suppressClick = false;
    let point: { x: number; y: number } | null = null;
    let bounds: DOMRect | null = null;
    let frame = 0;
    let scroll: number | null = null;
    const surface = document.createElement("div");
    surface.className = "board-pan-surface";
    surface.setAttribute("aria-hidden", "true");
    const cursor = document.createElementNS(
      "http://www.w3.org/2000/svg",
      "svg",
    );
    cursor.classList.add("board-pan-cursor");
    cursor.setAttribute("viewBox", "0 0 24 24");
    cursor.setAttribute("aria-hidden", "true");
    const hand = document.createElementNS("http://www.w3.org/2000/svg", "path");
    cursor.append(hand);
    const refreshBounds = () => {
      if (!held) return;
      bounds = node.getBoundingClientRect();
      Object.assign(surface.style, {
        left: `${bounds.left}px`,
        top: `${bounds.top}px`,
        width: `${bounds.right - bounds.left}px`,
        height: `${bounds.bottom - bounds.top}px`,
      });
    };
    const placeCursor = (positionChanged: boolean) => {
      const inside =
        point &&
        bounds &&
        point.x >= bounds.left &&
        point.x < bounds.right &&
        point.y >= bounds.top &&
        point.y < bounds.bottom;
      if (
        inside &&
        point &&
        (positionChanged || cursor.style.visibility !== "visible")
      ) {
        cursor.style.transform = `translate3d(${point.x - 9}px, ${point.y - 8}px, 0)`;
      }
      const visibility = inside ? "visible" : "hidden";
      if (cursor.style.visibility !== visibility)
        cursor.style.visibility = visibility;
    };
    const drawCursor = () => {
      if (!held) {
        if (frame) cancelAnimationFrame(frame);
        frame = 0;
        scroll = null;
        surface.remove();
        cursor.remove();
        return;
      }
      const state = gesture ? "active" : "ready";
      if (cursor.dataset.state !== state) {
        cursor.dataset.state = state;
        hand.setAttribute(
          "d",
          gesture
            ? "M7 10V8a1.5 1.5 0 0 1 3 0V7a1.5 1.5 0 0 1 3 0v1a1.5 1.5 0 0 1 3 0v1a1.5 1.5 0 0 1 3 0v5c0 4-2 6-6 6h-2c-2 0-3-1-4-3l-3-4a1.5 1.5 0 0 1 2-2l2 2V10Z"
            : "M7 12V5a1.5 1.5 0 0 1 3 0v5-7a1.5 1.5 0 0 1 3 0v7-6a1.5 1.5 0 0 1 3 0v7-4a1.5 1.5 0 0 1 3 0v7c0 4-2 7-6 7h-2c-2 0-3-1-4-3l-4-5a1.5 1.5 0 0 1 2-2l3 3V12Z",
        );
      }
      placeCursor(true);
      if (!surface.isConnected) document.body.append(surface, cursor);
    };
    const paint = () => {
      frame = 0;
      if (scroll !== null) {
        node.scrollTo({ left: scroll, behavior: "instant" });
        scroll = null;
      }
      drawCursor();
    };
    const schedule = () => {
      if (held && !frame) frame = requestAnimationFrame(paint);
    };
    const layout = () => {
      refreshBounds();
      schedule();
    };
    const parentScroll = (event: Event) => {
      if (!(event.target instanceof Node) || !node.contains(event.target))
        layout();
    };
    const trackCursor = (event: PointerEvent) => {
      if (event.pointerType && event.pointerType !== "mouse") return;
      point = { x: event.clientX, y: event.clientY };
      // Crossing the boundary cannot wait a frame while the native cursor changes immediately.
      if (held) placeCursor(false);
      schedule();
    };
    const leaveWindow = () => {
      point = null;
      drawCursor();
    };
    const finish = () => {
      if (scroll !== null) {
        node.scrollTo({ left: scroll, behavior: "instant" });
        scroll = null;
      }
      gesture = null;
      document.documentElement.classList.remove("is-panning");
      if (held) node.dataset.spacePan = "ready";
      else delete node.dataset.spacePan;
      drawCursor();
    };
    const reset = () => {
      held = false;
      finish();
    };
    const keyDown = (event: KeyboardEvent) => {
      if (
        event.code !== "Space" ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey
      )
        return;
      if (held && event.repeat) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      const target = event.target;
      if (
        target instanceof Element &&
        target.closest(
          "input, textarea, select, [contenteditable]:not([contenteditable='false']), [role='textbox'], [role='combobox']",
        )
      )
        return;
      if (
        target instanceof Element &&
        target.closest("button, a, [role='button']") &&
        !node.matches(":hover") &&
        !surface.matches(":hover")
      )
        return;
      if (document.querySelector("dialog[open]")) return;
      if (!held) {
        held = true;
        refreshBounds();
      }
      if (!gesture) node.dataset.spacePan = "ready";
      drawCursor();
      // Keep Space-only keyboard pickup on a focused card; a pointer pan cancels that pickup.
      if (!(target instanceof Element && target.closest(".card")))
        event.preventDefault();
    };
    const keyUp = (event: KeyboardEvent) => {
      if (event.code === "Space") reset();
    };
    const down = (event: PointerEvent) => {
      suppressClick = false;
      if (
        !held ||
        event.button !== 0 ||
        (event.pointerType && event.pointerType !== "mouse")
      )
        return;
      event.preventDefault();
      event.stopPropagation();
      start.current();
      gesture = {
        pointer: event.pointerId,
        x: event.clientX,
        scroll: node.scrollLeft,
      };
      suppressClick = true;
      node.dataset.spacePan = "active";
      document.documentElement.classList.add("is-panning");
      point = { x: event.clientX, y: event.clientY };
      drawCursor();
    };
    const move = (event: PointerEvent) => {
      if (!gesture || event.pointerId !== gesture.pointer) return;
      if (event.buttons === 0) {
        finish();
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      scroll = gesture.scroll - (event.clientX - gesture.x);
      schedule();
    };
    const up = (event: PointerEvent) => {
      if (!gesture || event.pointerId !== gesture.pointer) return;
      event.preventDefault();
      event.stopPropagation();
      finish();
    };
    const click = (event: MouseEvent) => {
      if (!suppressClick || event.detail === 0) return;
      event.preventDefault();
      event.stopPropagation();
      suppressClick = false;
    };
    const resize = new ResizeObserver(layout);
    resize.observe(node);
    window.addEventListener("pointermove", trackCursor, true);
    document.documentElement.addEventListener("pointerleave", leaveWindow);
    window.addEventListener("keydown", keyDown, true);
    window.addEventListener("keyup", keyUp, true);
    window.addEventListener("blur", reset);
    node.addEventListener("pointerdown", down, true);
    surface.addEventListener("pointerdown", down, true);
    window.addEventListener("resize", layout);
    window.addEventListener("scroll", parentScroll, true);
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
    window.addEventListener("click", click, true);
    return () => {
      reset();
      resize.disconnect();
      window.removeEventListener("pointermove", trackCursor, true);
      document.documentElement.removeEventListener("pointerleave", leaveWindow);
      window.removeEventListener("keydown", keyDown, true);
      window.removeEventListener("keyup", keyUp, true);
      window.removeEventListener("blur", reset);
      node.removeEventListener("pointerdown", down, true);
      surface.removeEventListener("pointerdown", down, true);
      window.removeEventListener("resize", layout);
      window.removeEventListener("scroll", parentScroll, true);
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", up, true);
      window.removeEventListener("click", click, true);
    };
  }, [board, disabled]);
}
