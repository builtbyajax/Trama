import { useCallback, useEffect, useRef } from "react";

/** Degrees of tilt per px/s of horizontal pointer speed, and the most the card leans. */
const GAIN = 0.0045;
const MAX = 4.5;
/** How fast the measured speed follows new moves and fades once they stop, in seconds. */
const SMOOTHING = 0.05;
const FADE = 0.09;
/** Milliseconds without a move before the pointer counts as resting. */
const IDLE = 40;
/** A damped spring, just short of critical: it settles without swinging back and forth. */
const STIFFNESS = 170;
const DAMPING = 2 * Math.sqrt(STIFFNESS) * 0.9;

const clamp = (value: number, limit: number) =>
  Math.max(-limit, Math.min(limit, value));

/**
 * Leans the dragged card with the pointer's horizontal speed, as if it hung from the hand that
 * holds it: pulled right, its right end drops. It pivots on the point where it was grabbed and
 * straightens once the pointer rests. Only the card's `rotate` changes, so the drag position, the
 * slot and the column under the pointer keep using the unrotated geometry.
 */
export function useDragTilt(
  active: boolean,
  grab: { x: number; y: number } | null,
  reduceMotion: boolean,
) {
  const card = useRef<HTMLElement | null>(null);
  const state = useRef({
    speed: 0,
    angle: 0,
    spin: 0,
    x: 0,
    moved: 0,
    time: 0,
  });
  const frame = useRef(0);
  const live = useRef(false);
  live.current = active && !reduceMotion;

  const step = useCallback(function step(now: number) {
    const s = state.current;
    const dt = Math.min(0.05, (now - s.time) / 1000) || 1 / 60;
    s.time = now;
    // Without new moves the speed fades, or a card held still would stay leaning.
    if (now - s.moved > IDLE) s.speed *= Math.exp(-dt / FADE);
    const target = live.current ? clamp(s.speed * GAIN, MAX) : 0;
    s.spin += (STIFFNESS * (target - s.angle) - DAMPING * s.spin) * dt;
    s.angle += s.spin * dt;
    const node = card.current;
    // Released or cancelled, it keeps easing to straight while the overlay lands, then stops.
    if (!live.current && Math.abs(s.angle) < 0.02 && Math.abs(s.spin) < 0.1) {
      s.angle = s.spin = 0;
      if (node) node.style.rotate = "";
      frame.current = 0;
      return;
    }
    if (node) node.style.rotate = `${s.angle.toFixed(3)}deg`;
    frame.current = requestAnimationFrame(step);
  }, []);

  useEffect(() => {
    if (!active || reduceMotion) return;
    const s = state.current;
    s.speed = 0;
    s.x = Number.NaN;
    const move = (event: PointerEvent) => {
      // Speed in px/s from the time between events, so the lean doesn't depend on the frame rate.
      const now = event.timeStamp;
      if (Number.isFinite(s.x)) {
        const dt = Math.max(0.004, (now - s.moved) / 1000);
        const blend = 1 - Math.exp(-dt / SMOOTHING);
        s.speed += ((event.clientX - s.x) / dt - s.speed) * blend;
      }
      s.x = event.clientX;
      s.moved = now;
    };
    window.addEventListener("pointermove", move);
    if (!frame.current) {
      s.time = performance.now();
      frame.current = requestAnimationFrame(step);
    }
    return () => window.removeEventListener("pointermove", move);
  }, [active, reduceMotion, step]);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  return useCallback(
    (node: HTMLElement | null) => {
      card.current = node;
      if (node && grab) node.style.transformOrigin = `${grab.x}px ${grab.y}px`;
    },
    [grab],
  );
}
