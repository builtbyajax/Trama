import { useStoredState } from "./useStoredState";

const sidebarExpandedKey = "trama.sidebar.expanded.v1";
const sidebarWidthKey = "trama.sidebar.width.v1";
// Wide enough for the notes footer, New note and New folder side by side.
export const SIDEBAR_MIN_WIDTH = 224;
export const SIDEBAR_MAX_WIDTH = 360;

/** One saved visibility and width for the sidebar across the app. */
export function useSidebarLayout() {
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
  return {
    sidebarExpanded,
    sidebarWidth,
    setSidebarWidth,
    toggleSidebar: () => setSidebarExpanded((expanded) => !expanded),
  };
}
