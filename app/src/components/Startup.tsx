import { useState } from "react";
import { t } from "../lib/i18n";
import { BrandMark } from "./BrandMark";
import { Modal } from "./Modal";
import { WindowCaption } from "./WindowControls";

export function Startup({
  error,
  onRetry,
}: {
  error?: string | null;
  onRetry?: () => Promise<unknown>;
}) {
  const [retrying, setRetrying] = useState(false);
  const [diagnosis, setDiagnosis] = useState(false);
  const failed = error && !retrying;
  return (
    <div className="window">
      <WindowCaption />
      <main className="fatal" data-tauri-drag-region>
        {failed ? (
          <section className="startup-problem">
            <BrandMark size={44} />
            <div role="alert">
              <h1>{t("Couldn't open the workspace")}</h1>
              <p>{t("Try loading the workspace again.")}</p>
            </div>
            <div className="startup-actions">
              <button
                type="button"
                className="button primary"
                onClick={() => {
                  setRetrying(true);
                  void onRetry?.().finally(() => setRetrying(false));
                }}
              >
                <span className="button-label">{t("Try again")}</span>
              </button>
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
      {failed && diagnosis && (
        <Modal title={t("Details")} onClose={() => setDiagnosis(false)}>
          <p className="startup-technical selectable">{error}</p>
        </Modal>
      )}
    </div>
  );
}
