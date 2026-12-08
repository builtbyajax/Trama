import { useEffect, useState } from "react";
import { inTauri } from "../lib/api";
import { t } from "../lib/i18n";
import { isWindows } from "../lib/shortcuts";

export const usesWindowControls = () => isWindows && inTauri();

export function WindowCaption() {
  if (!usesWindowControls()) return null;
  return (
    <header className="topbar" data-tauri-drag-region="deep">
      <div className="topbar-actions">
        <WindowControls />
      </div>
    </header>
  );
}

/** Minimize, maximize or restore, and close, drawn like the system's own on Windows. */
export function WindowControls() {
  const [maximized, setMaximized] = useState(false);
  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void import("@tauri-apps/api/window").then(async ({ getCurrentWindow }) => {
      const window = getCurrentWindow();
      const sync = () =>
        void window.isMaximized().then((value) => {
          if (!disposed) setMaximized(value);
        });
      sync();
      const fn = await window.onResized(sync);
      if (disposed) fn();
      else unlisten = fn;
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);
  const run = (action: "minimize" | "toggleMaximize" | "close") =>
    void import("@tauri-apps/api/window").then(({ getCurrentWindow }) =>
      getCurrentWindow()[action](),
    );
  return (
    <div className="window-controls">
      <button
        type="button"
        tabIndex={-1}
        aria-label={t("Minimize")}
        onClick={() => run("minimize")}
      >
        <svg viewBox="0 0 10 10" aria-hidden="true">
          <path d="M0 5.5h10" />
        </svg>
      </button>
      <button
        type="button"
        tabIndex={-1}
        aria-label={maximized ? t("Restore") : t("Maximize")}
        onClick={() => run("toggleMaximize")}
      >
        <svg viewBox="0 0 10 10" aria-hidden="true">
          {maximized ? (
            <path d="M2.5 2.5V.5h7v7h-2M.5 2.5h7v7h-7z" />
          ) : (
            <path d="M.5.5h9v9h-9z" />
          )}
        </svg>
      </button>
      <button
        type="button"
        tabIndex={-1}
        className="close"
        aria-label={t("Close window")}
        onClick={() => run("close")}
      >
        <svg viewBox="0 0 10 10" aria-hidden="true">
          <path d="M.5.5l9 9M9.5.5l-9 9" />
        </svg>
      </button>
    </div>
  );
}
