// @vitest-environment jsdom
import { StrictMode, useRef } from "react";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useOverlayExit } from "./useOverlayExit";

let finish: () => void;
let reduced = false;
function Example({ open }: { open: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const exitRef = useOverlayExit(ref);
  return open ? (
    <div
      ref={exitRef}
      className="test-menu"
      id="live-menu"
      style={{ zIndex: 200 }}
    >
      <button autoFocus>Action</button>
    </div>
  ) : null;
}
const flush = () =>
  act(async () => {
    await Promise.resolve();
  });
beforeEach(() => {
  reduced = false;
  vi.stubGlobal("matchMedia", () => ({ matches: reduced }));
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
    x: 10,
    y: 20,
    left: 10,
    top: 20,
    width: 200,
    height: 100,
    right: 210,
    bottom: 120,
    toJSON() {},
  });
  HTMLElement.prototype.animate = vi.fn(
    () =>
      ({
        finished: new Promise<void>((resolve) => {
          finish = resolve;
        }),
      }) as unknown as Animation,
  );
});
afterEach(async () => {
  cleanup();
  await flush();
  finish?.();
  await flush();
  Reflect.deleteProperty(HTMLElement.prototype, "animate");
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
it("unmounts immediately and removes its inert visual copy after the exit", async () => {
  const { rerender } = render(<Example open />);
  rerender(<Example open={false} />);
  await flush();
  expect(document.getElementById("live-menu")).toBeNull();
  const ghost = document.querySelector<HTMLElement>(".overlay-exit")!;
  expect(ghost.inert).toBe(true);
  expect(ghost.hasAttribute("popover")).toBe(false);
  expect(ghost.style.zIndex).toBe("200");
  expect(ghost.getAttribute("aria-hidden")).toBe("true");
  expect(ghost.querySelector("[autofocus], [id]")).toBeNull();
  finish();
  await flush();
  expect(document.querySelector(".overlay-exit")).toBeNull();
});
it("does not leave copies on Strict Mode ref checks or reduced motion", async () => {
  const { rerender } = render(
    <StrictMode>
      <Example open />
    </StrictMode>,
  );
  await flush();
  expect(document.querySelector(".overlay-exit")).toBeNull();
  reduced = true;
  rerender(
    <StrictMode>
      <Example open={false} />
    </StrictMode>,
  );
  await flush();
  expect(document.querySelector(".overlay-exit")).toBeNull();
});
it("removes an old exit when the same menu reopens quickly", async () => {
  const { rerender } = render(<Example open />);
  rerender(<Example open={false} />);
  await flush();
  expect(document.querySelector(".overlay-exit")).not.toBeNull();
  rerender(<Example open />);
  await flush();
  expect(document.querySelector(".overlay-exit")).toBeNull();
  expect(document.getElementById("live-menu")).not.toBeNull();
});
it("removes exit scrollbars without changing the content width or scroll position", async () => {
  const { rerender } = render(<Example open />);
  const source = document.getElementById("live-menu")!;
  Object.assign(source.style, {
    overflowY: "scroll",
    paddingRight: "12px",
    paddingBottom: "8px",
  });
  Object.defineProperties(source, {
    offsetWidth: { value: 200 },
    clientWidth: { value: 192 },
    offsetHeight: { value: 100 },
    clientHeight: { value: 100 },
  });
  source.scrollTop = 41;
  rerender(<Example open={false} />);
  await flush();
  const copy = document.querySelector<HTMLElement>(".overlay-exit .test-menu")!;
  expect(copy.style.overflow).toBe("hidden");
  expect(copy.style.paddingRight).toBe("20px");
  expect(copy.style.paddingBottom).toBe("8px");
  expect(copy.scrollTop).toBe(41);
  finish();
  await flush();
});
