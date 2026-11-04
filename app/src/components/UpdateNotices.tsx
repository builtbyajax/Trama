import { t } from "../lib/i18n";
import { ConnectionNotice } from "./ConnectionNotice";

export function UpdateNotices({
  availableVersion,
  installing,
  readyToRestart = false,
  installError = null,
  onRestart,
  restartNotice,
  onDismissRestart,
  onDismissUpdate,
  onInstall,
  onReleaseNotes,
}: {
  availableVersion: string | null;
  installing: boolean;
  readyToRestart?: boolean;
  installError?: string | null;
  onRestart: () => void;
  restartNotice: boolean;
  onDismissRestart: () => void;
  onDismissUpdate: () => void;
  onInstall: () => void;
  onReleaseNotes: () => void;
}) {
  return (
    <>
      {restartNotice && (
        <ConnectionNotice
          label={t("Dismiss restart notice")}
          tone="warning"
          message={t("Restart agent sessions to reconnect to the MCP.")}
          action={{
            label: t("Close"),
            icon: "close",
            onClick: onDismissRestart,
          }}
        />
      )}
      {(availableVersion || readyToRestart) && (
        <ConnectionNotice
          label={t("Updates")}
          tone={
            installing
              ? "progress"
              : readyToRestart
                ? "success"
                : installError
                  ? "error"
                  : "info"
          }
          message={
            readyToRestart
              ? t("Update ready to restart.")
              : installError
                ? installError
                : installing
                  ? t("Installing update…")
                  : t("Version {0} is available.", [availableVersion ?? ""])
          }
          action={{
            label: readyToRestart ? t("Restart") : t("Install"),
            showLabel: true,
            onClick: readyToRestart ? onRestart : onInstall,
          }}
          extraActions={
            !readyToRestart && (
              <>
                <button
                  className="icon-button connection-refresh connection-labeled-action"
                  onClick={onReleaseNotes}
                >
                  {t("View release notes")}
                </button>
                <button
                  className="icon-button connection-refresh connection-labeled-action"
                  onClick={onDismissUpdate}
                >
                  {t("Dismiss update notice")}
                </button>
              </>
            )
          }
        />
      )}
    </>
  );
}
