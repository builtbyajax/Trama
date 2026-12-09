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

/** Tab visits every swatch. Arrows move and select within the palette. */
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
  /** With no selection, clicking the field label focuses the first color. */
  value: number | null;
  onChange: (value: number) => void;
  /** The colors to choose from; the projects' by default. */
  palette?: { value: string; name: string }[];
}) {
  const labelTarget = value ?? 0;
  function keyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const step =
      event.key === "ArrowRight" || event.key === "ArrowDown"
        ? 1
        : event.key === "ArrowLeft" || event.key === "ArrowUp"
          ? -1
          : 0;
    if (!step) return;
    event.preventDefault();
    const next = (index + step + palette.length) % palette.length;
    onChange(next);
    event.currentTarget
      .closest(".color-picker")
      ?.querySelector<HTMLElement>(`[data-hue="${next}"]`)
      ?.focus();
  }
  return (
    <div className="color-picker" role="radiogroup" aria-labelledby={labelId}>
      {palette.map(({ value: hue, name }, index) => (
        <button
          key={hue}
          id={index === labelTarget ? id : undefined}
          type="button"
          role="radio"
          aria-checked={index === value}
          aria-label={name}
          data-tooltip={name}
          data-hue={index}
          className="color-option"
          style={{ background: hue }}
          onClick={() => onChange(index)}
          onKeyDown={(event) => keyDown(event, index)}
        />
      ))}
    </div>
  );
}
