import { useEffect, useState } from "react";
import { App } from "./App";
import { WindowCaption } from "./components/WindowControls";
import { FirstWorkspace } from "./components/Workspaces";
import { listWorkspaces } from "./lib/api";
import { t } from "./lib/i18n";
import type { Workspaces } from "./lib/types";

/** The board, or the first screen while there is no workspace to open. */
export function Root() {
  const [list, setList] = useState<Workspaces | null>();
  useEffect(() => {
    listWorkspaces().then(setList, () => setList(null));
  }, []);
  if (list === undefined || (list && !list.pinned && !list.active))
    return (
      <div className="window">
        <WindowCaption />
        {list === undefined ? (
          <main className="fatal" data-tauri-drag-region>
            <span role="status">{t("Loading…")}</span>
          </main>
        ) : (
          <FirstWorkspace onEnter={setList} />
        )}
      </div>
    );
  return <App />;
}
