import { t } from "../lib/i18n";
import { AreaMark } from "./AreaMark";
import { Icon } from "./Icon";

export function AreaHead({
  readOnly = false,
  area,
  count,
  collapsed,
  onToggle,
  onHover,
}: {
  readOnly?: boolean;
  area: string | null;
  count: number;
  collapsed: boolean;
  onToggle: () => void;
  onHover?: (area: string | null | undefined) => void;
}) {
  const content = (
    <>
      <Icon name={collapsed ? "chevronRight" : "chevronDown"} size={12} />
      <AreaMark area={area} size={12} />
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
