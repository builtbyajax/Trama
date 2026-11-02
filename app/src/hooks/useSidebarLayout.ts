import { useEffect, useRef, useState } from "react";
import { useStoredState } from "./useStoredState";

const sidebarExpandedKey = "trama.sidebar.expanded.v1";
const sidebarWidthKey = "trama.sidebar.width.v1";
const notesTreeKey = "trama.notes.tree.v1";
// Wide enough for the notes footer, New note and New folder side by side.
export const SIDEBAR_MIN_WIDTH = 224;
export const SIDEBAR_MAX_WIDTH = 360;

/** Sidebar visibility is remembered; Notes keeps its own file-list preference. */
export function useSidebarLayout(rail: "notes" | "git" | "diff" | null) {
  const [sidebarExpanded, setSidebarExpanded] = useStoredState(
    sidebarExpandedKey,
    (saved) => saved !== "false",
    String,
  );
  const [sidebarWidth, setSidebarWidthState] = useStoredState(
    sidebarWidthKey,
    (saved) => {
      const width = Number(saved);
      return Number.isFinite(width) &&
        width >= SIDEBAR_MIN_WIDTH &&
        width <= SIDEBAR_MAX_WIDTH
        ? width
        : 232;
    },
    String,
  );
  const setSidebarWidth = (width: number) =>
    setSidebarWidthState(
      Math.min(
        SIDEBAR_MAX_WIDTH,
        Math.max(SIDEBAR_MIN_WIDTH, Math.round(width)),
      ),
    );
  const [notesTreeHidden, setNotesTreeHidden] = useStoredState(
    notesTreeKey,
    (saved) => saved === "hidden",
    (hidden) => (hidden ? "hidden" : "visible"),
  );
  const [historyHidden, hideHistory] = useStoredState(
    "trama.history.hidden.v1",
    (saved) => saved === "true",
    String,
  );
  const [diffFilesHidden, hideDiffFiles] = useStoredState(
    "trama.diff.files.hidden.v1",
    (saved) => saved === "true",
    String,
  );
  const [peek, setPeek] = useState<"off" | "on" | "leaving">("off");
  const peekTimer = useRef<number | undefined>(undefined);
  const showPeek = () => {
    window.clearTimeout(peekTimer.current);
    if (rail === "notes" && notesTreeHidden) setPeek("on");
  };
  const showPeekSoon = () => {
    window.clearTimeout(peekTimer.current);
    if (peek !== "off") showPeek();
    else peekTimer.current = window.setTimeout(showPeek, 150);
  };
  const closePeek = () =>
    setPeek((current) =>
      current === "off" ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "off"
        : "leaving",
    );
  const hidePeek = () => {
    window.clearTimeout(peekTimer.current);
    peekTimer.current = window.setTimeout(closePeek, 280);
  };
  const endPeek = () =>
    setPeek((current) => (current === "leaving" ? "off" : current));
  useEffect(() => setPeek("off"), [notesTreeHidden, rail]);
  // Editing hides the list only for a while, so that change is never saved.
  const hideNotesTree = (hidden: boolean, forEditing = false) =>
    setNotesTreeHidden(hidden, !forEditing);
  const toggleSidebar = () => {
    setPeek("off");
    setSidebarExpanded((expanded) => !expanded);
  };
  return {
    sidebarExpanded,
    sidebarWidth,
    setSidebarWidth,
    notesTreeHidden,
    hideNotesTree,
    historyHidden,
    hideHistory,
    diffFilesHidden,
    hideDiffFiles,
    toggleSidebar,
    peek,
    showPeek,
    showPeekSoon,
    hidePeek,
    endPeek,
  };
}
