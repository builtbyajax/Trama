import { useCallback, type RefObject } from "react";

const leaving = new Set<{ source: HTMLElement; remove: () => void }>();

/** A visual-only exit: React can unmount immediately, so actions and focus never wait. */
function exitOverlay(source: HTMLElement) {
  if (
    !source.isConnected ||
    typeof source.animate !== "function" ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  )
    return;
  const rect = source.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const modal = source instanceof HTMLDialogElement;
  if (modal && !source.open) return;
  const opacity = getComputedStyle(source).opacity;
  const copy = source.cloneNode(true) as HTMLElement;
  if (modal) copy.removeAttribute("open");
  copy
    .querySelectorAll("[data-overlay-motion]")
    .forEach((node) => node.remove());
  for (const node of [copy, ...copy.querySelectorAll("*")]) {
    node.removeAttribute("id");
    node.removeAttribute("autofocus");
  }
  Object.assign(copy.style, {
    display: getComputedStyle(source).display,
    flexDirection: getComputedStyle(source).flexDirection,
    position: "fixed",
    left: `${rect.left}px`,
    top: `${rect.top}px`,
    width: `${rect.width}px`,
    height: `${rect.height}px`,
    maxWidth: "none",
    maxHeight: "none",
    margin: "0",
    bottom: "auto",
    animation: "none",
    transition: "none",
    transform: "none",
  });
  const ghost = document.createElement("div");
  ghost.className = "overlay-exit";
  ghost.inert = true;
  ghost.setAttribute("aria-hidden", "true");
  ghost.setAttribute("popover", "manual");
  if (modal)
    ghost.style.background = getComputedStyle(
      source,
      "::backdrop",
    ).backgroundColor;
  ghost.append(copy);
  // Ref cleanup also runs in Strict Mode and on ref replacement; neither is a real exit.
  queueMicrotask(() => {
    if (source.isConnected) return;
    for (const item of leaving) if (source.contains(item.source)) item.remove();
    const item = {
      source,
      remove: () => {
        leaving.delete(item);
        ghost.remove();
      },
    };
    leaving.add(item);
    document.body.append(ghost);
    ghost.showPopover?.();
    const timing = {
      duration: 140,
      easing: "ease-in",
      fill: "forwards" as const,
    };
    const animation = copy.animate(
      [
        { opacity, transform: "translateY(0)" },
        { opacity: 0, transform: `translateY(${modal ? 2 : -2}px)` },
      ],
      timing,
    );
    if (modal)
      ghost.animate(
        [
          { backgroundColor: ghost.style.background },
          { backgroundColor: "transparent" },
        ],
        timing,
      );
    void animation.finished.then(item.remove, item.remove);
  });
}

export function useOverlayExit<T extends HTMLElement>(
  ref?: RefObject<T | null>,
) {
  return useCallback(
    (node: T | null) => {
      if (!node) return;
      if (ref) ref.current = node;
      node.dataset.overlayMotion = "";
      for (const item of leaving)
        if (item.source.className === node.className) item.remove();
      return () => {
        exitOverlay(node);
        if (ref) ref.current = null;
      };
    },
    [ref],
  );
}
