import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { useReducedMotion } from "../hooks/useReducedMotion";
import { t } from "../lib/i18n";
import { BrandMark } from "./BrandMark";
import { Modal } from "./Modal";
import { WindowCaption } from "./WindowControls";

const threads = [
  { x: 22, y: 73, width: 84, height: 12, fill: "var(--agent)" },
  { x: 43, y: 22, width: 12, height: 84, fill: "var(--accent)" },
  { x: 22, y: 43, width: 84, height: 12, fill: "var(--agent)" },
  { x: 73, y: 22, width: 12, height: 84, fill: "var(--accent)" },
];
const boot = performance.now();

function StartupMark({ retrying }: { retrying: boolean }) {
  const ref = useRef<SVGSVGElement>(null);
  const reducedMotion = useReducedMotion();
  useLayoutEffect(() => {
    const svg = ref.current;
    if (!svg || reducedMotion) return;
    const bars = Array.from(svg.querySelectorAll("rect"));
    const step = 480;
    const cycle = step * bars.length;
    const startup = retrying ? performance.now() : boot;
    let frame: number;
    let painted = -1;
    function draw(now: number) {
      const elapsed = Math.max(0, now - startup);
      const current = Math.floor(elapsed / step);
      if (current !== painted) {
        // Draw the newest thread above the previous threads, including across the loop boundary.
        for (let offset = 1; offset <= bars.length; offset++)
          svg!.append(bars[(current + offset) % bars.length]);
        painted = current;
      }
      bars.forEach((bar, index) => {
        const total = elapsed - index * step;
        const age = total % cycle;
        const reveal = Math.min(1, Math.max(0, age / (step * 0.92)));
        const inset = `${100 * (1 - reveal) ** 2}%`;
        bar.style.clipPath = `inset(${
          [`0 0 0 ${inset}`, `${inset} 0 0`, `0 ${inset} 0 0`, `0 0 ${inset}`][
            index
          ]
        }) view-box`;
        bar.style.opacity = String(
          total < 0 ? 0 : 1 - Math.min(1, Math.max(0, (age - 2 * step) / step)),
        );
      });
      frame = requestAnimationFrame(draw);
    }
    draw(performance.now());
    return () => cancelAnimationFrame(frame);
  }, [reducedMotion, retrying]);
  return reducedMotion ? (
    <BrandMark size={68} />
  ) : (
    <svg
      ref={ref}
      width="68"
      height="68"
      viewBox="0 0 128 128"
      aria-hidden="true"
    >
      {threads.map((thread, index) => (
        <rect key={index} {...thread} rx={6} />
      ))}
    </svg>
  );
}

export function Startup({
  error,
  onRetry,
}: {
  error?: string | null;
  onRetry?: () => Promise<unknown>;
}) {
  const [retrying, setRetrying] = useState(false);
  const [diagnosis, setDiagnosis] = useState(false);
  const failed = error && !retrying;
  return (
    <div className="window">
      <WindowCaption />
      <main className="fatal" data-tauri-drag-region>
        {failed ? (
          <section className="startup-problem">
            <BrandMark size={44} />
            <div role="alert">
              <h1>{t("Couldn't open the workspace")}</h1>
              <p>{t("Try loading the workspace again.")}</p>
            </div>
            <div className="startup-actions">
              <button
                type="button"
                className="button primary"
                onClick={() => {
                  setRetrying(true);
                  void onRetry?.().finally(() => setRetrying(false));
                }}
              >
                <span className="button-label">{t("Try again")}</span>
              </button>
              <button
                type="button"
                className="button startup-diagnosis"
                onClick={() => setDiagnosis(true)}
              >
                <span className="button-label">{t("View diagnostics")}</span>
              </button>
            </div>
          </section>
        ) : (
          <div
            className="startup-mark"
            role="status"
            data-tauri-drag-region
            style={
              {
                "--startup-wait": `${retrying ? 140 : Math.max(0, 140 - (performance.now() - boot))}ms`,
              } as CSSProperties
            }
          >
            <span className="loading-sr">{t("Loading…")}</span>
            <StartupMark retrying={retrying} />
          </div>
        )}
      </main>
      {failed && diagnosis && (
        <Modal title={t("Details")} onClose={() => setDiagnosis(false)}>
          <p className="startup-technical selectable">{error}</p>
        </Modal>
      )}
    </div>
  );
}
