import { categoryIcon } from "../lib/categories";
import { useRef, useState } from "react";
import { presenceTitle, shortName, useAgentProfiles } from "../lib/agents";
import { areaColor } from "../lib/areas";
import {
  activeFilters,
  filterKeys,
  type BoardFilter,
  type FilterKey,
} from "../lib/filters";
import { stageName } from "../lib/flow";
import { laneSections } from "../lib/lanes";
import { locale, t } from "../lib/i18n";
import {
  boardStatuses,
  statusTitle,
  type FlowStage,
  type Task,
} from "../lib/types";
import { Glyph } from "./BoardFilters";
import { Icon, StatusIcon } from "./Icon";
import { ContextMenu, type MenuItem } from "./Sidebar";

const titles: Record<FilterKey, () => string> = {
  areas: () => t("Area"),
  who: () => t("Who"),
  stages: () => t("Stage"),
  categories: () => t("Category"),
};

/**
 * The one filter bar of the board, the list and the flow: a button each for Area, Who, Stage and
 * Category that opens its list. A filter in force shows only its name and an x that clears it,
 * the values chosen are in its list.
 */
export function FilterBar({
  tasks,
  stages,
  filter,
  onFilter,
  onManageCategories,
}: {
  /** The tasks the options come from. */
  tasks: Task[];
  stages: FlowStage[];
  filter: BoardFilter;
  onFilter: (patch: Partial<BoardFilter>) => void;
  onManageCategories: () => void;
}) {
  const profiles = useAgentProfiles();
  const buttons = useRef<Partial<Record<FilterKey, HTMLButtonElement | null>>>(
    {},
  );
  const anchor = useRef<HTMLElement | null>(null);
  const [menu, setMenu] = useState<{
    x: number;
    y: number;
    key: FilterKey;
  } | null>(null);
  const areaNames = [...new Set(tasks.flatMap((task) => task.area ?? []))].sort(
    (a, b) => a.localeCompare(b, locale),
  );
  const categories = [...new Set(tasks.map((task) => task.category))].sort(
    (a, b) => a.localeCompare(b, locale),
  );
  const held = [...profiles.values()].filter((profile) =>
    tasks.some((task) => task.agentProfileId === profile.id),
  );
  const active = activeFilters(filter);

  const toggle = (key: FilterKey, value: string) =>
    onFilter({
      [key]: filter[key].includes(value)
        ? filter[key].filter((item) => item !== value)
        : [...filter[key], value],
    });
  const options = (key: FilterKey): MenuItem[] => {
    const pick = (label: string, value: string, extra: Partial<MenuItem>) => ({
      label,
      checked: filter[key].includes(value),
      onSelect: () => toggle(key, value),
      ...extra,
    });
    if (key === "areas")
      return [
        ...areaNames.map((name) =>
          pick(name, name, {
            leading: (
              <i
                className="area-dot"
                style={{ background: areaColor(name, areaNames) }}
              />
            ),
          }),
        ),
        ...(tasks.some((task) => !task.area)
          ? [pick(t("No area"), "", { separated: areaNames.length > 0 })]
          : []),
      ];
    if (key === "who")
      return [
        pick(t("You"), "user", { leading: <Glyph who="user" /> }),
        pick(t("All agents"), "agent:*", { leading: <Glyph who="agent" /> }),
        ...held.map((profile) =>
          pick(shortName(profile.displayName), `agent:${profile.id}`, {
            leading: <Glyph who="agent" profileId={profile.id} />,
            tag:
              profile.presence === "offline"
                ? t("Not connected")
                : presenceTitle[profile.presence],
          }),
        ),
      ];
    if (key === "stages")
      return laneSections([...boardStatuses, "done"], stages, tasks).map(
        (section) =>
          pick(
            section.stage
              ? stageName(section.stage)
              : statusTitle[section.status],
            section.id,
            {
              leading: <StatusIcon status={section.status} />,
            },
          ),
      );
    return categories.map((name) =>
      pick(name, name, {
        leading: <Icon name={categoryIcon(name)} size={14} />,
      }),
    );
  };
  const items: MenuItem[] = menu
    ? [
        ...options(menu.key),
        ...(menu.key === "categories"
          ? [
              {
                label: t("Manage categories…"),
                icon: "gear" as const,
                pinned: true,
                onSelect: onManageCategories,
              },
            ]
          : []),
      ]
    : [];

  // A filter with nothing to choose from stays out, unless something is still chosen in it.
  const shown = filterKeys.filter(
    (key) => filter[key].length > 0 || options(key).length > 0,
  );
  return (
    <div className="filter-bar" role="group" aria-label={t("Filters")}>
      {shown.map((key) => {
        const open = menu?.key === key;
        return (
          <div
            key={key}
            className={`filter-pick ${open ? "open" : ""} ${filter[key].length ? "on" : ""}`}
          >
            <button
              ref={(node) => {
                buttons.current[key] = node;
              }}
              type="button"
              className="filter-pick-button"
              aria-haspopup="menu"
              aria-expanded={open}
              onClick={(event) => {
                if (open) return setMenu(null);
                const rect =
                  event.currentTarget.parentElement!.getBoundingClientRect();
                anchor.current = event.currentTarget;
                setMenu({ x: rect.left, y: rect.bottom + 6, key });
              }}
            >
              <span className="button-label">{titles[key]()}</span>
              {!filter[key].length && <Icon name="chevronDown" size={11} />}
            </button>
            {filter[key].length > 0 && (
              <button
                type="button"
                className="filter-clear"
                aria-label={t("Clear the filter {0}", [titles[key]()])}
                data-tooltip={t("Clear the filter {0}", [titles[key]()])}
                onClick={() => onFilter({ [key]: [] })}
              >
                <Icon name="close" size={10} />
              </button>
            )}
          </div>
        );
      })}
      {active >= 2 && (
        <button
          type="button"
          className="button ghost small"
          onClick={() =>
            onFilter({ areas: [], who: [], stages: [], categories: [] })
          }
        >
          <span className="button-label">{t("Clear")}</span>
        </button>
      )}
      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          anchor={anchor}
          label={titles[menu.key]()}
          items={items}
          onClose={(restoreFocus) => {
            if (restoreFocus) buttons.current[menu.key]?.focus();
            setMenu(null);
          }}
        />
      )}
    </div>
  );
}
