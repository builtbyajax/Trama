// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { RollingCount } from "./RollingCount";

const motion = vi.hoisted(() => ({ reduced: false }));
vi.mock("../hooks/useReducedMotion", () => ({
  useReducedMotion: () => motion.reduced,
}));

afterEach(() => {
  cleanup();
  motion.reduced = false;
});

it("shows just one intermediate digit when the value makes a big jump", () => {
  const view = render(<RollingCount value={1} />);
  view.rerender(<RollingCount value={9} />);
  const up = view.container.querySelector(".rolling-track")!;
  expect(up.getAttribute("data-from")).toBe("1");
  expect(up.getAttribute("data-through")).toBe("5");
  expect(up.textContent).toBe("9");
  expect(up.hasAttribute("data-down")).toBe(false);

  view.rerender(<RollingCount value={1} />);
  const down = view.container.querySelector(".rolling-track")!;
  expect(down.getAttribute("data-from")).toBe("9");
  expect(down.getAttribute("data-through")).toBe("5");
  expect(down.hasAttribute("data-down")).toBe(true);
  expect(down.textContent).toBe("1");
});

it("starts the entrance with a single CSS animation and keeps the real value in the DOM", () => {
  const count = (value: number) => (
    <StrictMode>
      <RollingCount value={value} animateOnMount mountDelay={24} />
    </StrictMode>
  );
  const view = render(count(306));
  const track = view.container.querySelector<HTMLElement>(".rolling-track")!;
  expect(track.textContent).toBe("306");
  expect(track.hasAttribute("data-entry")).toBe(true);
  expect(track.style.getPropertyValue("--roll-delay")).toBe("24ms");

  view.rerender(count(307));
  expect(view.container.querySelector("[data-entry]")).toBeNull();
  expect(view.container.querySelector(".rolling-track")?.textContent).toBe("7");
  expect(view.container.textContent).toBe("307");
});

it("renders zero statically then rolls it when the count updates", () => {
  const view = render(<RollingCount value={0} animateOnMount />);
  expect(view.container.textContent).toBe("0");
  expect(view.container.querySelector(".rolling-track")).toBeNull();
  view.rerender(<RollingCount value={3} animateOnMount />);
  expect(
    view.container.querySelector(".rolling-track")?.getAttribute("data-from"),
  ).toBe("0");
  expect(view.container.querySelector("[data-entry]")).toBeNull();
});

it("keeps whole values centered when a calendar count gains or loses a digit", () => {
  const view = render(<RollingCount value={110} animateOnMount centered />);
  const track = () =>
    view.container.querySelector<HTMLElement>(".rolling-track[data-centered]")!;

  expect(track().getAttribute("data-from")).toBe("98");
  expect(track().style.getPropertyValue("--roll-digits")).toBe("3");
  view.rerender(<RollingCount value={98} animateOnMount centered />);
  expect(track().getAttribute("data-from")).toBe("110");
  expect(track().textContent).toBe("98");
  expect(track().style.getPropertyValue("--roll-digits")).toBe("3");
  expect(track().hasAttribute("data-down")).toBe(true);
  view.rerender(<RollingCount value={110} animateOnMount centered />);
  expect(track().getAttribute("data-from")).toBe("98");
  expect(track().textContent).toBe("110");
  expect(track().hasAttribute("data-down")).toBe(false);
});

it("shows the exact value when motion is reduced", () => {
  motion.reduced = true;
  const view = render(<RollingCount value={9} animateOnMount />);
  view.rerender(<RollingCount value={1} animateOnMount />);
  expect(view.container.textContent).toBe("1");
  expect(view.container.querySelector(".rolling-track")).toBeNull();
});
