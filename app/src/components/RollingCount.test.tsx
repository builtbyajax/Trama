// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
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
  const view = render(<RollingCount value={9} />);
  expect(animate).not.toHaveBeenCalled();
  view.rerender(<RollingCount value={10} />);
  expect(animate.mock.calls[0][0]).toEqual([
    { transform: "translateY(100%)", opacity: 0 },
    { transform: "translateY(0)", opacity: 1 },
  ]);
  expect(
    view.container.querySelector(".rolling-count-outgoing")?.textContent,
  ).toBe("9");
  view.rerender(<RollingCount value={8} />);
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
