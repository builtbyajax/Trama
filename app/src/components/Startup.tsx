import { useState } from "react";
import { t } from "../lib/i18n";
import { BrandMark } from "./BrandMark";
import { Modal } from "./Modal";
import { PendingButton } from "./PendingButton";
import { WindowCaption } from "./WindowControls";

export function Startup({
  error,
  onRetry,
  onCreateWorkspace,
}: {
  error?: string | null;
  onRetry?: () => Promise<unknown>;
  onCreateWorkspace?: () => void;
}) {
  const [retrying, setRetrying] = useState(false);
  const [diagnosis, setDiagnosis] = useState(false);
  return (
    <div className="window">
      <WindowCaption />
      <main className="fatal" data-tauri-drag-region>
        {error ? (
          <section className="startup-problem">
            <BrandMark size={44} />
            <div role="alert">
              <h1>{t("Couldn't open the workspace")}</h1>
              <p>
                {onCreateWorkspace
                  ? t("Create a new workspace or try opening this one again.")
                  : t("Try loading the workspace again.")}
              </p>
            </div>
            <div className="startup-actions">
              {onCreateWorkspace && (
                <button
                  type="button"
                  className="button primary"
                  onClick={onCreateWorkspace}
                >
                  <span className="button-label">{t("New workspace")}</span>
                </button>
              )}
              <PendingButton
                className={onCreateWorkspace ? "button" : "button primary"}
                pending={retrying}
                pendingLabel={t("Try again")}
                disabled={!onRetry}
                onClick={() => {
                  if (!onRetry) return;
                  setRetrying(true);
                  void onRetry().finally(() => setRetrying(false));
                }}
              >
                <span className="button-label">{t("Try again")}</span>
              </PendingButton>
              <button
                type="button"
                className="button startup-diagnosis"
                onClick={() => setDiagnosis(true)}
              >
                <span className="button-label">{t("View diagnostics")}</span>
              </button>
            </div>
          </section>
        ) : (
          <span className="loading-sr startup-loading" role="status">
            {t("Loading…")}
          </span>
        )}
      </main>
      {error && diagnosis && (
        <Modal title={t("Details")} onClose={() => setDiagnosis(false)}>
          <p className="startup-technical selectable">{error}</p>
        </Modal>
      )}
    </div>
  );
}
