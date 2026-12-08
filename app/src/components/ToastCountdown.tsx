import { useLayoutEffect, useRef, type CSSProperties } from "react";

export function ToastCountdown({ duration }: { duration: number }) {
  const outline = useRef<SVGSVGElement>(null);
  const path = useRef<SVGPathElement>(null);

  useLayoutEffect(() => {
    const svg = outline.current!;
    const stroke = path.current!;
    const update = (width: number, height: number) => {
      const inset = 1;
      const radius = 15;
      const right = width - inset;
      const bottom = height - inset;
      const corner = `A ${radius} ${radius} 0 0 1`;
      stroke.setAttribute(
        "d",
        `M ${width / 2} ${inset}
         H ${right - radius} ${corner} ${right} ${inset + radius}
         V ${bottom - radius} ${corner} ${right - radius} ${bottom}
         H ${inset + radius} ${corner} ${inset} ${bottom - radius}
         V ${inset + radius} ${corner} ${inset + radius} ${inset} Z`,
      );
    };
    const { width, height } = svg.getBoundingClientRect();
    update(width, height);
    const observer = new ResizeObserver(([entry]) => {
      update(entry.contentRect.width, entry.contentRect.height);
    });
    observer.observe(svg);
    return () => observer.disconnect();
  }, []);

  return (
    <svg
      ref={outline}
      className="toast-time"
      style={{ "--toast-time": `${duration}ms` } as CSSProperties}
      aria-hidden="true"
    >
      <path ref={path} pathLength="100" />
    </svg>
  );
}
