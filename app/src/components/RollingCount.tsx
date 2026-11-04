import { useLayoutEffect, useRef } from "react";
import { useReducedMotion } from "../hooks/useReducedMotion";

/** Rolls toward the next count without moving the column's heading. */
export function RollingCount({ value }: { value: number }) {
  const number = useRef<HTMLSpanElement>(null);
  const previous = useRef(value);
  const reduceMotion = useReducedMotion();
  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = value;
    const current = number.current;
    if (!current || before === value || reduceMotion) return;
    const outgoing = document.createElement("span");
    outgoing.className = "rolling-count-outgoing";
    outgoing.textContent = String(before);
    current.parentElement!.append(outgoing);
    const direction = value > before ? 1 : -1;
    const timing = { duration: 300, easing: "cubic-bezier(.2,.8,.2,1)" };
    const enter = current.animate(
      [
        { transform: `translateY(${direction * 100}%)`, opacity: 0 },
        { transform: "translateY(0)", opacity: 1 },
      ],
      timing,
    );
    const exit = outgoing.animate(
      [
        { transform: "translateY(0)", opacity: 1 },
        { transform: `translateY(${-direction * 100}%)`, opacity: 0 },
      ],
      timing,
    );
    void exit.finished.then(
      () => outgoing.remove(),
      () => {},
    );
    return () => {
      enter.cancel();
      exit.cancel();
      outgoing.remove();
    };
  }, [value, reduceMotion]);
  return (
    <span className="rolling-count" aria-hidden="true">
      <span ref={number}>{value}</span>
    </span>
  );
}
