import type { KeyboardEvent } from "react";
import { projectHues } from "./Sidebar";
import { t } from "../lib/i18n";

const hueNames = [
  t("Amber"),
  t("Green"),
  t("Coral"),
  t("Cyan"),
  t("Pink"),
  t("Olive"),
  t("Purple"),
  t("Blue"),
  t("Mint"),
  t("Sage"),
  t("Sand"),
  t("Gray"),
];

/** Palette as a radio group: arrows move and choose, like native radios. */
export function ColorPicker({
  id,
  labelId,
  value,
  onChange,
  palette = projectHues.map((hue, index) => ({
    value: hue,
    name: hueNames[index],
  })),
}: {
  id: string;
  labelId: string;
  /** None chosen yet: the first color takes the focus. */
  value: number | null;
  onChange: (value: number) => void;
  /** The colors to choose from; the projects' by default. */
  palette?: { value: string; name: string }[];
}) {
  const focused = value ?? 0;
  function keyDown(event: KeyboardEvent<HTMLDivElement>) {
    const step =
      event.key === "ArrowRight" || event.key === "ArrowDown"
        ? 1
        : event.key === "ArrowLeft" || event.key === "ArrowUp"
          ? -1
          : 0;
    if (!step) return;
    event.preventDefault();
    const next = (focused + step + palette.length) % palette.length;
    onChange(next);
    event.currentTarget
      .querySelector<HTMLElement>(`[data-hue="${next}"]`)
      ?.focus();
  }
  return (
    <div
      className="color-picker"
      role="radiogroup"
      aria-labelledby={labelId}
      onKeyDown={keyDown}
    >
      {palette.map(({ value: hue, name }, index) => (
        <button
          key={hue}
          id={index === focused ? id : undefined}
          type="button"
          role="radio"
          aria-checked={index === value}
          aria-label={name}
          data-tooltip={name}
          data-hue={index}
          tabIndex={index === focused ? 0 : -1}
          className="color-option"
          style={{ background: hue }}
          onClick={() => onChange(index)}
        />
      ))}
    </div>
  );
}
