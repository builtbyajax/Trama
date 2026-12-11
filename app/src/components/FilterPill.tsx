import type { ReactNode, Ref } from "react";
import { t } from "../lib/i18n";
import { Icon } from "./Icon";

export function FilterPill({
  ref,
  className = "",
  label,
  open,
  onClear,
  children,
}: {
  ref?: Ref<HTMLDivElement>;
  className?: string;
  label: string;
  open: boolean;
  onClear?: () => void;
  children: ReactNode;
}) {
  const clearLabel = t("Clear the filter {0}", [label]);
  return (
    <div
      ref={ref}
      className={`filter-pick ${open ? "open" : ""} ${onClear ? "on" : ""} ${className}`}
    >
      {children}
      {onClear && (
        <button
          type="button"
          className="filter-clear"
          aria-label={clearLabel}
          data-tooltip={clearLabel}
          onClick={onClear}
        >
          <Icon name="close" size={10} />
        </button>
      )}
    </div>
  );
}
