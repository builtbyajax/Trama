import { useEffect, useState } from "react";
import { App } from "./App";
import { Startup } from "./components/Startup";
import { WindowCaption } from "./components/WindowControls";
import { FirstWorkspace } from "./components/Workspaces";
import { listWorkspaces } from "./lib/api";
import type { Workspaces } from "./lib/types";

/** The board, or the first screen while there is no workspace to open. */
export function Root() {
  const [list, setList] = useState<Workspaces | null>();
  useEffect(() => {
    listWorkspaces().then(setList, () => setList(null));
  }, []);
  if (list === undefined) return <Startup />;
  if (list && !list.pinned && !list.active)
    return (
      <div className="window">
        <WindowCaption />
        <FirstWorkspace onEnter={setList} />
      </div>
    );
  return <App />;
}
