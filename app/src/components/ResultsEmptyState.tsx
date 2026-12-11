import { t } from "../lib/i18n";
import { Icon, type IconName } from "./Icon";

export function ResultsEmptyState({
  title,
  icon = "search",
  onClear,
}: {
  title: string;
  icon?: IconName;
  onClear?: () => void;
}) {
  return (
    <div className="empty-state results-empty">
      <Icon name={icon} size={22} />
      <div className="results-empty-message" role="status">
        <strong>{title}</strong>
        {onClear && <p>{t("Try a shorter or different search term.")}</p>}
      </div>
      {onClear && (
        <button type="button" className="button ghost small" onClick={onClear}>
          <span className="button-label">{t("Clear search")}</span>
        </button>
      )}
    </div>
  );
}
