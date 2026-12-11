import { addTransitionType, startTransition } from "react";

export function slideTabs(
  forward: boolean,
  open: () => void,
  scope: "page" | "task" = "page",
) {
  if (
    typeof document.startViewTransition !== "function" ||
    matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    open();
    return;
  }
  const type = scope === "task" ? "task-tab-slide" : "tab-slide";
  startTransition(() => {
    addTransitionType(`${type}-${forward ? "forward" : "back"}`);
    open();
  });
}
