/** Fade the clipped edges of a vertical scroll area without moving its scrollbar. */
export function attachScrollFade(node: HTMLElement | null) {
  if (!node) return;
  node.classList.add("scroll-fade");
  const update = () => {
    const maxScroll = node.scrollHeight - node.clientHeight;
    node.toggleAttribute("data-fade-overflow", maxScroll > 0);
    node.style.setProperty(
      "--fade-top",
      `${Math.max(0, Math.min(32, node.scrollTop))}px`,
    );
    node.style.setProperty(
      "--fade-bottom",
      `${Math.max(0, Math.min(32, maxScroll - node.scrollTop))}px`,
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
