export function animatePageReveal(
  blocks: Iterable<Element>,
  staggerMs = 90,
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
        duration: 210,
        delay: Math.min(index, maxStaggerSteps) * staggerMs,
        easing: "ease-out",
        fill: "backwards",
      },
    ),
  );
  return () => animations.forEach((animation) => animation.cancel());
}
