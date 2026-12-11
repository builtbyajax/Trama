export const pageRevealTiming = { duration: 210, stagger: 90 };

export function animatePageReveal(
  blocks: Iterable<Element>,
  staggerMs = pageRevealTiming.stagger,
  maxStaggerSteps = 6,
) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const animations = Array.from(blocks, (block, index) =>
    block.animate(
      [
        { opacity: 0, translate: "0 8px" },
        { opacity: 1, translate: "0 0" },
      ],
      {
        duration: pageRevealTiming.duration,
        delay: Math.min(index, maxStaggerSteps) * staggerMs,
        easing: "ease-out",
        fill: "backwards",
      },
    ),
  );
  return () => animations.forEach((animation) => animation.cancel());
}

/** Reveal the blocks in view without animating the rest of a long list or document. */
export function animateVisiblePageReveal(
  container: HTMLElement | null,
  selector: string,
  staggerMs?: number,
  maxStaggerSteps?: number,
) {
  if (!container) return;
  const bounds = container.getBoundingClientRect();
  const topEdge = Math.max(0, bounds.top);
  const bottomEdge = Math.min(window.innerHeight, bounds.bottom);
  const visible: Element[] = [];
  for (const block of container.querySelectorAll(selector)) {
    const { top, bottom } = block.getBoundingClientRect();
    if (top >= bottomEdge) break;
    if (bottom > topEdge) visible.push(block);
  }
  return animatePageReveal(visible, staggerMs, maxStaggerSteps);
}
