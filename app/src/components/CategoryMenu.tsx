import { useRef, useState } from "react";
import { categoryIcon } from "../lib/categories";
import { t } from "../lib/i18n";
import { AreaMark } from "./AreaMark";
import { Icon } from "./Icon";
import { ContextMenu, type MenuItem } from "./Sidebar";

/** A task property with the same menu as the board filters. */
export function CategoryMenu({
  kind = "category",
  value,
  categories,
  onChange,
}: {
  kind?: "category" | "area";
  value: string | null;
  categories: string[];
  onChange: (value: string | null) => void;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [position, setPosition] = useState<{ x: number; y: number } | null>(
    null,
  );
  const isCategory = kind === "category";
  const label = t(isCategory ? "Category" : "Area");
  const displayValue = value ?? t("No area");
  function choose(name: string | null) {
    trigger.current?.focus();
    if (name !== value) onChange(name);
  }
  const items: MenuItem[] = categories.map((name) => ({
    label: name,
    checked: name === value,
    leading: isCategory ? (
      <Icon name={categoryIcon(name)} size={14} />
    ) : (
      <AreaMark area={name} />
    ),
    onSelect: () => choose(name),
  }));
  if (!isCategory)
    items.unshift({
      label: t("No area"),
      checked: value === null,
      leading: <AreaMark area={null} />,
      onSelect: () => choose(null),
    });

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={`prop-chip ${position ? "open" : ""} ${value === null ? "empty" : ""}`}
        aria-haspopup="menu"
        aria-expanded={Boolean(position)}
        aria-label={t(isCategory ? "Category: {0}" : "Area: {0}", [
          displayValue,
        ])}
        onClick={(event) => {
          if (position) return setPosition(null);
          const rect = event.currentTarget.getBoundingClientRect();
          setPosition({ x: rect.left, y: rect.bottom + 6 });
        }}
      >
        {isCategory && value && <Icon name={categoryIcon(value)} size={13} />}
        {!isCategory && value && <AreaMark area={value} size={13} />}
        <span className="prop-chip-key button-label">{label}</span>
        <span className="button-label truncate">{displayValue}</span>
        <Icon name="chevronDown" size={12} />
      </button>
      {position && (
        <ContextMenu
          {...position}
          anchor={trigger}
          label={label}
          items={items}
          onClose={(restoreFocus) => {
            if (restoreFocus) trigger.current?.focus();
            setPosition(null);
          }}
          search={{
            label: t("Search or create…"),
            empty: () => t(isCategory ? "No categories." : "No areas."),
            create: (name) => ({
              label: t(
                isCategory ? "Create category “{0}”" : "Create area “{0}”",
                [name],
              ),
              icon: "plus",
              onSelect: () => choose(name),
            }),
          }}
        />
      )}
    </>
  );
}
