import { useLayoutEffect, useRef } from "react";
import { useReducedMotion } from "../hooks/useReducedMotion";

/** Rolls only changed digits, matching their place from the right. */
export function RollingCount({
  value,
  animateOnMount = false,
}: {
  value: number;
  animateOnMount?: boolean;
}) {
  const number = useRef<HTMLSpanElement>(null);
  const previous = useRef<number | null>(null);
  const reduceMotion = useReducedMotion();
  const digits = String(value).split("");
  useLayoutEffect(
    () => () => {
      previous.current = null;
    },
    [],
  );
  useLayoutEffect(() => {
    const before = previous.current ?? (animateOnMount ? 0 : value);
    previous.current = value;
    if (!number.current || before === value || reduceMotion) return;
    const oldDigits = String(before);
    const direction = value > before ? 1 : -1;
    const timing = { duration: 300, easing: "cubic-bezier(.2,.8,.2,1)" };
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
      cleanups.push(() => {
        enter.cancel();
        exit.cancel();
        outgoing.remove();
      });
    }
    return () => cleanups.forEach((clean) => clean());
  }, [value, reduceMotion, animateOnMount]);
  return (
    <span ref={number} className="rolling-count" aria-hidden="true">
      {digits.map((digit, index) => (
        <span className="rolling-digit" key={digits.length - index}>
          <span>{digit}</span>
        </span>
      ))}
    </span>
  );
}
