// @vitest-environment jsdom
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Tooltips } from "./Tooltips";
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  document.documentElement.classList.remove("is-panning");
});
it("suppresses hover and focus tooltips while panning, including pending timers", () => {
  vi.useFakeTimers();
  const view = render(
    <>
      <div className="board">
        <button data-tooltip="Move">Move</button>
      </div>
      <Tooltips />
    </>,
  );
  const button = view.getByRole("button");
  fireEvent.pointerOver(button);
  document.documentElement.classList.add("is-panning");
  act(() => vi.advanceTimersByTime(400));
  expect(document.querySelector(".tooltip")).toBeNull();
  fireEvent.pointerOver(button);
  fireEvent.focusIn(button);
  act(() => vi.advanceTimersByTime(400));
  expect(document.querySelector(".tooltip")).toBeNull();
  document.documentElement.classList.remove("is-panning");
  const board = view.container.querySelector<HTMLElement>(".board")!;
  board.dataset.spacePan = "ready";
  fireEvent.pointerOver(button);
  act(() => vi.advanceTimersByTime(400));
  expect(document.querySelector(".tooltip")).toBeNull();
  delete board.dataset.spacePan;
  fireEvent.pointerOver(button);
  act(() => vi.advanceTimersByTime(400));
  expect(document.querySelector(".tooltip")?.textContent).toBe("Move");
});
