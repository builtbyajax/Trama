import { useLayoutEffect, useRef, useState } from "react";
import { useReducedMotion } from "../hooks/useReducedMotion";

const rollTiming = { duration: 300, easing: "cubic-bezier(.2,.8,.2,1)" };

/** Rolls the whole number once on entry, then only the digits that change. */
export function RollingCount({
  value,
  animateOnMount = false,
  mountDelay = 80,
}: {
  value: number;
  animateOnMount?: boolean;
  mountDelay?: number;
}) {
  const number = useRef<HTMLSpanElement>(null);
  const previous = useRef<number | null>(null);
  const reduceMotion = useReducedMotion();
  const [entryValue, setEntryValue] = useState(
    animateOnMount && value > 0 && !reduceMotion ? value : null,
  );
  if (entryValue !== null && (value !== entryValue || reduceMotion))
    setEntryValue(null);
  const entering = entryValue !== null;
  const digits = String(value).split("");
  useLayoutEffect(() => {
    const before = previous.current ?? value;
    previous.current = value;
    if (!number.current || before === value || reduceMotion) return;
    const oldDigits = String(before);
    const direction = value > before ? 1 : -1;
    const cleanups: (() => void)[] = [];
    for (const [index, digit] of [...number.current.children].entries()) {
      const current = digit.firstElementChild as HTMLSpanElement;
      const oldDigit =
        oldDigits[oldDigits.length - String(value).length + index];
      if (oldDigit === current.textContent) continue;
      const outgoing = document.createElement("span");
      outgoing.className = "rolling-count-outgoing";
      outgoing.textContent = oldDigit ?? "";
      digit.append(outgoing);
      const enter = current.animate(
        [
          {
            transform: `translateY(${direction * 100}%)`,
            opacity: 0,
          },
          { transform: "translateY(0)", opacity: 1 },
        ],
        rollTiming,
      );
      const exit = outgoing.animate(
        [
          { transform: "translateY(0)", opacity: 1 },
          {
            transform: `translateY(${-direction * 100}%)`,
            opacity: 0,
          },
        ],
        { ...rollTiming, fill: "forwards" },
      );
      void exit.finished.then(
        () => outgoing.remove(),
        () => {},
      );
      cleanups.push(() => {
        enter.cancel();
        exit.cancel();
        outgoing.remove();
      });
    }
    return () => cleanups.forEach((clean) => clean());
  }, [value, reduceMotion]);
  return (
    <span
      ref={number}
      className="rolling-count"
      data-entering={entering || undefined}
      aria-hidden="true"
    >
      {digits.map((digit, index) => (
        <span className="rolling-digit" key={digits.length - index}>
          <span>{digit}</span>
        </span>
      ))}
      {entering && (
        <span
          className="rolling-count-entry"
          style={{
            animationDelay: `${mountDelay}ms`,
            animationDuration: `${rollTiming.duration}ms`,
            animationTimingFunction: rollTiming.easing,
          }}
          onAnimationEnd={() => setEntryValue(null)}
        >
          <span>{entryValue - 1}</span>
          <span>{entryValue}</span>
        </span>
      )}
    </span>
  );
}
