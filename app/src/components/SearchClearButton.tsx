import { t } from "../lib/i18n";
import { Icon } from "./Icon";

export function SearchClearButton({ onClear }: { onClear: () => void }) {
  return (
    <button
      type="button"
      className="icon-button search-clear"
      aria-label={t("Clear search")}
      onPointerDown={(event) => {
        // Keep the field focused when clearing with a pointer.
        if (event.button === 0) event.preventDefault();
      }}
      onClick={onClear}
    >
      <Icon name="eraser" size={14} />
    </button>
  );
}
