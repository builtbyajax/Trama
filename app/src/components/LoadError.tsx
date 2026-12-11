import type { ReactNode } from "react";
import { t } from "../lib/i18n";
import { Icon } from "./Icon";
import { PendingButton } from "./PendingButton";

export function LoadError({
  title,
  detail,
  retrying,
  onRetry,
  children,
}: {
  title: string;
  detail: string;
  retrying: boolean;
  onRetry: () => void;
  children?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <Icon name="warning" size={22} />
      <div className="empty-error-title">
        <strong role="alert">{title}</strong>
        <span
          className="empty-error-info"
          role="img"
          tabIndex={0}
          aria-label={detail}
          data-tooltip={detail}
        >
          <Icon name="info" size={14} />
        </span>
      </div>
      <div className="empty-actions">
        <PendingButton
          className="button"
          aria-label={t("Try again")}
          pending={retrying}
          pendingLabel={t("Retrying…")}
          onClick={onRetry}
        >
          <span className="button-label">{t("Try again")}</span>
        </PendingButton>
        {children}
      </div>
    </div>
  );
}
