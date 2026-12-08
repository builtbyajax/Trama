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

it("keeps a clicked tooltip closed when a transition retargets a stationary pointer", () => {
  vi.useFakeTimers();
  const view = render(
    <>
      <button data-tooltip="Board">Board</button>
      <div data-testid="page" />
      <Tooltips />
    </>,
  );
  const button = view.getByRole("button");
  const page = view.getByTestId("page");
  const pointer = (node: HTMLElement, type: string, clientX: number) =>
    fireEvent(node, new MouseEvent(type, { bubbles: true, clientX }));
  const wait = () => act(() => vi.advanceTimersByTime(400));
  const tooltip = () => document.querySelector(".tooltip");

  pointer(button, "pointerover", 20);
  wait();
  expect(tooltip()?.textContent).toBe("Board");
  pointer(button, "pointerdown", 20);
  pointer(page, "pointerover", 20);
  pointer(button, "pointerover", 20);
  wait();
  expect(tooltip()).toBeNull();

  pointer(page, "pointerover", 90);
  pointer(button, "pointerover", 20);
  wait();
  expect(tooltip()?.textContent).toBe("Board");
});
