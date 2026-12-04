/** Fade the clipped edges of a scroll area while preserving its scrollbar. */
export function attachScrollFade(
  node: HTMLElement | null,
  axis: "vertical" | "horizontal" = "vertical",
) {
  if (!node) return;
  const horizontal = axis === "horizontal";
  node.classList.add(horizontal ? "scroll-fade-x" : "scroll-fade");
  const update = () => {
    const maxScroll = horizontal
      ? node.scrollWidth - node.clientWidth
      : node.scrollHeight - node.clientHeight;
    const offset = horizontal ? node.scrollLeft : node.scrollTop;
    node.toggleAttribute("data-fade-overflow", maxScroll > 0);
    node.style.setProperty(
      horizontal ? "--fade-left" : "--fade-top",
      `${Math.max(0, Math.min(32, offset))}px`,
    );
    node.style.setProperty(
      horizontal ? "--fade-right" : "--fade-bottom",
      `${Math.max(0, Math.min(32, maxScroll - offset))}px`,
    );
  };
  const resize =
    typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
  resize?.observe(node);
  const content = new MutationObserver(update);
  content.observe(node, {
    childList: true,
    subtree: true,
    characterData: true,
  });
  node.addEventListener("scroll", update, { passive: true });
  update();
  return () => {
    resize?.disconnect();
    content.disconnect();
    node.removeEventListener("scroll", update);
  };
}
