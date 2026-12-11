import { type CSSProperties, useState } from "react";
import { useReducedMotion } from "../hooks/useReducedMotion";

export const countRevealOffset = 60;

function RollTrack({
  digit,
  from,
  through,
  down,
  delay,
  centerWidth,
}: {
  digit: string;
  from: string;
  through?: string;
  down?: boolean;
  delay?: number;
  centerWidth?: number;
}) {
  return (
    <span
      className="rolling-track"
      data-from={from}
      data-through={through}
      data-down={down || undefined}
      data-entry={delay !== undefined || undefined}
      data-centered={centerWidth !== undefined || undefined}
      style={
        delay === undefined && centerWidth === undefined
          ? undefined
          : ({
              "--roll-delay": delay === undefined ? undefined : `${delay}ms`,
              "--roll-digits": centerWidth,
            } as CSSProperties)
      }
    >
      {digit}
    </span>
  );
}

export function RollingCount({
  value,
  animateOnMount = false,
  mountDelay = 24,
  centered = false,
}: {
  value: number;
  animateOnMount?: boolean;
  mountDelay?: number;
  centered?: boolean;
}) {
  const reduceMotion = useReducedMotion();
  const [roll, setRoll] = useState<{
    value: number;
    from: number | "entry" | null;
  }>(() => ({
    value,
    from: animateOnMount && value > 0 && !reduceMotion ? "entry" : null,
  }));
  if (roll.value !== value || (reduceMotion && roll.from !== null)) {
    setRoll({ value, from: reduceMotion ? null : roll.value });
  }

  const label = String(value);
  const from = reduceMotion ? null : roll.from;
  const oldDigits = typeof from === "number" ? String(from) : "";
  const down = typeof from === "number" && value < from;
  const direction = down ? -1 : 1;

  return (
    <span className="rolling-count" aria-hidden="true">
      {from === null ? (
        label
      ) : from === "entry" ? (
        <RollTrack
          digit={label}
          from={String(Math.max(0, value - 12))}
          through={value > 1 ? String(Math.max(1, value - 4)) : undefined}
          delay={mountDelay}
          centerWidth={centered ? label.length : undefined}
        />
      ) : centered && oldDigits.length !== label.length ? (
        <RollTrack
          key={label}
          digit={label}
          from={oldDigits}
          down={down}
          centerWidth={Math.max(oldDigits.length, label.length)}
        />
      ) : (
        Array.from(label, (digit, index) => {
          const place = label.length - index;
          const oldDigit = oldDigits[oldDigits.length - place];
          const start = oldDigit === undefined ? 0 : Number(oldDigit);
          const distance = ((Number(digit) - start) * direction + 10) % 10;
          const middle =
            distance > 1
              ? String((start + direction * Math.floor(distance / 2) + 10) % 10)
              : undefined;
          return (
            <span className="rolling-digit" key={place}>
              {oldDigit !== digit && Number.isFinite(distance) ? (
                <RollTrack
                  key={digit}
                  digit={digit}
                  from={oldDigit ?? ""}
                  through={middle}
                  down={down}
                />
              ) : (
                digit
              )}
            </span>
          );
        })
      )}
    </span>
  );
}
