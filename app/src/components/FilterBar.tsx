import { categoryIcon } from "../lib/categories";
import { useRef, useState } from "react";
import { presenceTitle, shortName, useAgentProfiles } from "../lib/agents";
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
import { AreaMark } from "./AreaMark";
import { FilterPill } from "./FilterPill";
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
  areas,
  stages,
  filter,
  onFilter,
  onManageLabels,
}: {
  /** The tasks the options come from. */
  tasks: Task[];
  areas: string[];
  stages: FlowStage[];
  filter: BoardFilter;
  onFilter: (patch: Partial<BoardFilter>) => void;
  onManageLabels: (kind: "categories" | "areas") => void;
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
  const areaNames = [
    ...new Map(
      [...tasks.flatMap((task) => task.area ?? []), ...areas].map((name) => [
        name.toLowerCase(),
        name,
      ]),
    ).values(),
  ].sort((a, b) => a.localeCompare(b, locale));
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
        pick(t("No area"), "", { leading: <AreaMark area={null} /> }),
        ...areaNames.map((name) =>
          pick(name, name, {
            leading: <AreaMark area={name} />,
          }),
        ),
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
  const managed =
    menu?.key === "areas" || menu?.key === "categories" ? menu.key : null;
  const items: MenuItem[] = menu
    ? [
        ...options(menu.key),
        ...(managed
          ? [
              {
                label: t(
                  managed === "areas" ? "Manage areas…" : "Manage categories…",
                ),
                icon: "gear" as const,
                pinned: true,
                onSelect: () => onManageLabels(managed),
              },
            ]
          : []),
      ]
    : [];

  // Category and area menus also manage entries that have no tasks yet.
  const shown = filterKeys.filter(
    (key) =>
      key === "areas" ||
      key === "categories" ||
      filter[key].length > 0 ||
      options(key).length > 0,
  );
  return (
    <div className="filter-bar" role="group" aria-label={t("Filters")}>
      {shown.map((key) => {
        const open = menu?.key === key;
        return (
          <FilterPill
            key={key}
            label={titles[key]()}
            open={open}
            onClear={
              filter[key].length ? () => onFilter({ [key]: [] }) : undefined
            }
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
          </FilterPill>
        );
      })}
      {active >= 2 && (
        <div className="filter-pick">
          <button
            type="button"
            className="filter-pick-button"
            onClick={() =>
              onFilter({ areas: [], who: [], stages: [], categories: [] })
            }
          >
            <span className="button-label">{t("Clear")}</span>
          </button>
        </div>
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
