import { attachScrollFade } from "./scrollFade";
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
  const sourceStyle = getComputedStyle(source);
  const { opacity, zIndex } = sourceStyle;
  const inDialog = Boolean(source.closest("dialog[open]"));
  const copy = source.cloneNode(true) as HTMLElement;
  const originalNodes = [source, ...source.querySelectorAll<HTMLElement>("*")];
  const copiedNodes = [copy, ...copy.querySelectorAll<HTMLElement>("*")];
  const scrollPositions = originalNodes.flatMap((node, index) =>
    node.scrollTop || node.scrollLeft
      ? [
          {
            node: copiedNodes[index],
            top: node.scrollTop,
            left: node.scrollLeft,
          },
        ]
      : [],
  );
  if (modal) {
    // Preserve the laid-out panels, including a constrained/scrolled modal body.
    originalNodes.forEach((node, index) => {
      if (!node.matches(".modal-head, .modal-form, .modal-body, .modal-footer"))
        return;
      const bounds = node.getBoundingClientRect();
      Object.assign(copiedNodes[index].style, {
        width: `${bounds.width}px`,
        height: `${bounds.height}px`,
        flex: "none",
      });
    });
  }
  // The exit is a still image: keep its scroll offset, but no live scrollbar.
  originalNodes.forEach((node, index) => {
    const style = getComputedStyle(node);
    if (!/(auto|scroll)/.test(`${style.overflowX} ${style.overflowY}`)) return;
    const verticalGutter = Math.max(
      0,
      node.offsetWidth -
        node.clientWidth -
        (parseFloat(style.borderLeftWidth) || 0) -
        (parseFloat(style.borderRightWidth) || 0),
    );
    const horizontalGutter = Math.max(
      0,
      node.offsetHeight -
        node.clientHeight -
        (parseFloat(style.borderTopWidth) || 0) -
        (parseFloat(style.borderBottomWidth) || 0),
    );
    Object.assign(copiedNodes[index].style, {
      overflow: "hidden",
      scrollbarGutter: "auto",
      paddingRight: `${(parseFloat(style.paddingRight) || 0) + verticalGutter}px`,
      paddingBottom: `${(parseFloat(style.paddingBottom) || 0) + horizontalGutter}px`,
    });
  });
  if (modal) copy.removeAttribute("open");
  copy
    .querySelectorAll("[data-overlay-motion]")
    .forEach((node) => node.remove());
  for (const node of [copy, ...copy.querySelectorAll("*")]) {
    node.removeAttribute("id");
    node.removeAttribute("autofocus");
  }
  Object.assign(copy.style, {
    display: sourceStyle.display,
    flexDirection: sourceStyle.flexDirection,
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
  // Ordinary menus must fade in their own layer, including behind a sliding sidebar.
  if (inDialog) ghost.setAttribute("popover", "manual");
  else ghost.style.zIndex = zIndex || "auto";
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
    if (inDialog) ghost.showPopover?.();
    for (const position of scrollPositions) {
      position.node.scrollTop = position.top;
      position.node.scrollLeft = position.left;
    }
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
      const stopFade = node.matches(".popover-list")
        ? attachScrollFade(node.querySelector<HTMLElement>(".popover-rows"))
        : undefined;
      return () => {
        stopFade?.();
        exitOverlay(node);
        if (ref) ref.current = null;
      };
    },
    [ref],
  );
}
