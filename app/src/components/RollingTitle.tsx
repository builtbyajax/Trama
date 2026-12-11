import { useLayoutEffect, useRef } from "react";
import { useReducedMotion } from "../hooks/useReducedMotion";

const segmenter = new Intl.Segmenter();
const placeholder = "\u200b";

interface LetterColumn {
  slot: HTMLSpanElement;
  letter: HTMLSpanElement;
  value: string;
  animations: Set<Animation>;
  exits: Set<Animation>;
}

function glyph(value: string) {
  const letter = document.createElement("span");
  letter.className = "topbar-title-letter";
  letter.textContent = value || placeholder;
  return letter;
}

/** The host's children are managed together so a navigation can retarget the current roll. */
class TitleReels {
  private columns: LetterColumn[] = [];
  private label: string | undefined;

  constructor(private host: HTMLSpanElement) {}

  private append(value: string) {
    const slot = document.createElement("span");
    slot.className = "topbar-title-column";
    const letter = glyph(value);
    slot.append(letter);
    this.host.append(slot);
    const column = {
      slot,
      letter,
      value,
      animations: new Set<Animation>(),
      exits: new Set<Animation>(),
    };
    this.columns.push(column);
    return column;
  }

  clear() {
    const columns = this.columns;
    this.columns = [];
    for (const column of columns) {
      for (const animation of column.animations) animation.cancel();
    }
    this.host.replaceChildren();
  }

  private track(
    column: LetterColumn,
    animation: Animation,
    remove?: () => void,
  ) {
    column.animations.add(animation);
    column.slot.classList.add("rolling");
    const finish = () => {
      remove?.();
      column.animations.delete(animation);
      if (column.animations.size === 0) column.slot.classList.remove("rolling");
      while (this.columns.length) {
        const last = this.columns.at(-1)!;
        if (last.value || last.animations.size) break;
        last.slot.remove();
        this.columns.pop();
      }
    };
    void animation.finished.then(finish, finish);
  }

  set(label: string, instant: boolean) {
    if (label === this.label && !instant) return;
    this.label = label;
    const next = Array.from(
      segmenter.segment(label.normalize("NFC")),
      ({ segment }) => segment,
    );
    if (instant || !this.columns.length || !this.host.animate) {
      this.clear();
      for (const value of next) this.append(value);
      return;
    }

    // Sample the current frame in one pass, including when a roll is interrupted.
    const height = this.columns[0].slot.getBoundingClientRect().height;
    const changes = [];
    for (
      let index = 0;
      index < Math.max(next.length, this.columns.length);
      index++
    ) {
      const column = this.columns[index];
      const value = next[index] ?? "";
      if (column?.value === value) continue;
      const transform = column
        ? getComputedStyle(column.letter).transform
        : "none";
      const offset =
        transform === "none" ? 0 : new DOMMatrixReadOnly(transform).m42;
      changes.push({
        column,
        value,
        offset,
        before: column?.slot.getBoundingClientRect().width ?? 0,
      });
    }

    const rolls = changes.map(({ column, value, offset, before }, index) => {
      const timing = {
        duration: 200,
        delay: Math.min(index * 8, 60),
        easing: "cubic-bezier(.2,.8,.2,1)",
        fill: "backwards" as const,
      };
      if (!column) {
        column = this.append(value);
      } else {
        for (const exit of column.exits) exit.updatePlaybackRate(3);
        for (const animation of column.slot.getAnimations()) animation.cancel();
        const outgoing = column.letter;
        for (const animation of outgoing.getAnimations()) animation.cancel();
        if (column.value) {
          outgoing.classList.add("outgoing");
          const exit = outgoing.animate(
            [
              { transform: "translateY(" + offset + "px)" },
              { transform: "translateY(" + -height + "px)" },
            ],
            { ...timing, fill: "both" },
          );
          const current = column;
          current.exits.add(exit);
          this.track(current, exit, () => {
            outgoing.remove();
            current.exits.delete(exit);
          });
        } else {
          outgoing.remove();
        }
        column.value = value;
        column.letter = glyph(value);
        column.slot.append(column.letter);
      }
      if (value) {
        this.track(
          column,
          column.letter.animate(
            [
              { transform: "translateY(" + height + "px)" },
              { transform: "translateY(0)" },
            ],
            timing,
          ),
        );
      }
      return { column, before, timing };
    });

    // The total width follows the letters. There is no second animation on the title.
    const widths = rolls.map(
      ({ column }) => column.slot.getBoundingClientRect().width,
    );
    rolls.forEach(({ column, before, timing }, index) => {
      const width = widths[index];
      if (Math.abs(width - before) <= 0.2) return;
      this.track(
        column,
        column.slot.animate(
          [{ width: before + "px" }, { width: width + "px" }],
          timing,
        ),
      );
    });
  }
}

export function RollingTitle({
  label,
  tooltip = label,
  className = "",
}: {
  label: string;
  tooltip?: string;
  className?: string;
}) {
  const host = useRef<HTMLSpanElement>(null);
  const reels = useRef<TitleReels | null>(null);
  const reducedMotion = useReducedMotion();

  useLayoutEffect(() => {
    if (!host.current) return;
    const title = new TitleReels(host.current);
    reels.current = title;
    return () => {
      reels.current = null;
      title.clear();
    };
  }, []);

  useLayoutEffect(() => {
    reels.current?.set(label, reducedMotion);
  }, [label, reducedMotion]);

  return (
    <span
      className={"topbar-title button-label " + className}
      data-tooltip={tooltip}
    >
      <span className="sr-only">{label}</span>
      <span ref={host} className="topbar-title-reels" aria-hidden="true" />
    </span>
  );
}
