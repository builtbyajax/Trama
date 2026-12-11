import {
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
} from "react";

export interface SegmentedOption<T> {
  value: T;
  label: ReactNode;
  /** Extra attributes for the button, such as a tooltip or its shortcut. */
  props?: ButtonHTMLAttributes<HTMLButtonElement>;
}

/** Arrow keys move between radio items and choose the one they land on, wrapping at the ends. */
export function radioKeyDown(
  event: React.KeyboardEvent<HTMLElement>,
  count: number,
  index: number,
  choose: (index: number) => void,
) {
  const step =
    event.key === "ArrowRight" || event.key === "ArrowDown"
      ? 1
      : event.key === "ArrowLeft" || event.key === "ArrowUp"
        ? -1
        : event.key === "Home"
          ? -index
          : event.key === "End"
            ? count - 1 - index
            : null;
  if (step === null) return;
  event.preventDefault();
  choose((index + step + count) % count);
}

/**
 * The app's one control for a short single choice: a radio group where Tab reaches only the chosen
 * item and the arrows change it, as on macOS. The chosen item's fill is one thumb that slides to
 * the item chosen next.
 */
export function Segmented<T extends string | boolean>({
  options,
  value,
  onChange,
  label,
  labelledBy,
  size,
  className = "",
  arrows = true,
}: {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  label?: string;
  labelledBy?: string;
  size?: "small";
  className?: string;
  /** Off where the arrows belong to the page below, as in the project's tabs: then Tab reaches
   * every item. */
  arrows?: boolean;
}) {
  const group = useRef<HTMLDivElement>(null);
  const current = options.findIndex((option) => option.value === value);
  const [thumb, setThumb] = useState<React.CSSProperties | null>(null);
  // Follows the chosen item, and its size when the labels or the window change.
  useLayoutEffect(() => {
    const box = group.current;
    if (!box) return;
    const place = () => {
      const item = box.querySelectorAll<HTMLElement>('[role="radio"]')[current];
      if (item && !item.offsetWidth) return;
      setThumb(
        item
          ? {
              left: item.offsetLeft,
              top: item.offsetTop,
              width: item.offsetWidth,
              height: item.offsetHeight,
            }
          : null,
      );
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(box);
    return () => observer.disconnect();
  }, [current, options.length]);
  const choose = (index: number) => {
    group.current
      ?.querySelectorAll<HTMLButtonElement>('[role="radio"]')
      [index]?.focus();
    if (options[index].value !== value) onChange(options[index].value);
  };
  return (
    <div
      ref={group}
      className={["segmented", size, className].filter(Boolean).join(" ")}
      role="radiogroup"
      aria-label={label}
      aria-labelledby={labelledBy}
    >
      {thumb && (
        <span className="segmented-thumb" style={thumb} aria-hidden="true" />
      )}
      {options.map((option, index) => {
        const checked = index === current;
        return (
          <button
            key={String(option.value)}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={
              !arrows || checked || (current < 0 && index === 0) ? 0 : -1
            }
            {...option.props}
            onClick={() => !checked && onChange(option.value)}
            onKeyDown={
              arrows
                ? (event) => radioKeyDown(event, options.length, index, choose)
                : undefined
            }
          >
            {typeof option.label === "string" ? (
              <span className="button-label">{option.label}</span>
            ) : (
              option.label
            )}
          </button>
        );
      })}
    </div>
  );
}
