// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { RollingCount } from "./RollingCount";
const motion = vi.hoisted(() => ({ reduced: false }));
vi.mock("../hooks/useReducedMotion", () => ({
  useReducedMotion: () => motion.reduced,
}));
const originalAnimate = Element.prototype.animate;
const animations: { cancel: ReturnType<typeof vi.fn> }[] = [];
const animate = vi.fn(
  (_frames: Keyframe[], _options: KeyframeAnimationOptions) => {
    const animation = {
      cancel: vi.fn(),
      finished: new Promise<void>(() => {}),
    };
    animations.push(animation);
    return animation;
  },
);
beforeEach(() => {
  motion.reduced = false;
  animations.length = 0;
  animate.mockClear();
  Element.prototype.animate =
    animate as unknown as typeof Element.prototype.animate;
});
afterEach(() => {
  cleanup();
  Element.prototype.animate = originalAnimate;
});

it("rolls up when increasing and down when decreasing, cleaning interrupted frames", () => {
  const view = render(<RollingCount value={12} />);
  expect(animate).not.toHaveBeenCalled();
  view.rerender(<RollingCount value={13} />);
  expect(animate.mock.calls[0][0]).toEqual([
    { transform: "translateY(100%)", opacity: 0 },
    { transform: "translateY(0)", opacity: 1 },
  ]);
  expect(
    view.container.querySelector(".rolling-count-outgoing")?.textContent,
  ).toBe("2");
  view.rerender(<RollingCount value={12} />);
  expect(animations[0].cancel).toHaveBeenCalledOnce();
  expect(animate.mock.calls[2][0]).toEqual([
    { transform: "translateY(-100%)", opacity: 0 },
    { transform: "translateY(0)", opacity: 1 },
  ]);
  expect(
    view.container.querySelectorAll(".rolling-count-outgoing"),
  ).toHaveLength(1);
  view.unmount();
  expect(animations[2].cancel).toHaveBeenCalledOnce();
});
it("updates without motion when reduced motion is enabled", () => {
  motion.reduced = true;
  const view = render(<RollingCount value={1} />);
  view.rerender(<RollingCount value={2} />);
  expect(view.container.textContent).toBe("2");
  expect(animate).not.toHaveBeenCalled();
});

it.each([5, 10, 30])(
  "rolls once from the preceding value on entry to %i",
  (value) => {
    const view = render(
      <StrictMode>
        <RollingCount value={value} animateOnMount />
      </StrictMode>,
    );
    const reels = view.container.querySelectorAll(".rolling-count-entry");
    expect(reels).toHaveLength(1);
    expect([...reels[0].children].map((digit) => digit.textContent)).toEqual([
      String(value - 1),
      String(value),
    ]);
    expect(animate).not.toHaveBeenCalled();
    view.rerender(
      <StrictMode>
        <RollingCount value={value + 1} animateOnMount />
      </StrictMode>,
    );
    expect(view.container.querySelector(".rolling-count-entry")).toBeNull();
    view.rerender(
      <StrictMode>
        <RollingCount value={value} animateOnMount />
      </StrictMode>,
    );
    expect(view.container.querySelector(".rolling-count-entry")).toBeNull();
  },
);

it("keeps zero still on entry", () => {
  render(<RollingCount value={0} animateOnMount />);
  expect(animate).not.toHaveBeenCalled();
});

it("matches decimal places when the count gains or loses a digit", () => {
  const view = render(<RollingCount value={99} />);
  view.rerender(<RollingCount value={100} />);
  expect(animate).toHaveBeenCalledTimes(6);
  expect(
    [...view.container.querySelectorAll(".rolling-count-outgoing")].map(
      (n) => n.textContent,
    ),
  ).toEqual(["", "9", "9"]);
  view.rerender(<RollingCount value={99} />);
  expect(view.container.querySelectorAll(".rolling-digit")).toHaveLength(2);
  expect(
    [...view.container.querySelectorAll(".rolling-count-outgoing")].map(
      (n) => n.textContent,
    ),
  ).toEqual(["0", "0"]);
});
it("keeps unchanged digits still during a carry", () => {
  const view = render(<RollingCount value={109} />);
  view.rerender(<RollingCount value={110} />);
  expect(animate).toHaveBeenCalledTimes(4);
  expect(view.container.querySelector(".rolling-digit")?.textContent).toBe("1");
});
