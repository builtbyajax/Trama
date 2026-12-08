import { areaColor } from "../lib/areas";
import { t } from "../lib/i18n";
import { Icon } from "./Icon";

export function AreaHead({
  readOnly = false,
  area,
  names,
  count,
  collapsed,
  onToggle,
  onHover,
}: {
  readOnly?: boolean;
  area: string | null;
  names: string[];
  count: number;
  collapsed: boolean;
  onToggle: () => void;
  onHover?: (area: string | null | undefined) => void;
}) {
  const content = (
    <>
      <Icon name={collapsed ? "chevronRight" : "chevronDown"} size={12} />
      <i className="area-dot" style={{ background: areaColor(area, names) }} />
      <span className="truncate button-label">{area ?? t("No area")}</span>
      <span className="count">{count}</span>
    </>
  );
  if (readOnly) return <div className="board-area-heading">{content}</div>;
  return (
    <button
      type="button"
      className="board-area-heading"
      aria-expanded={!collapsed}
      onPointerEnter={() => onHover?.(area)}
      onPointerLeave={() => onHover?.(undefined)}
      onClick={onToggle}
    >
      {content}
    </button>
  );
}
