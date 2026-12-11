import type { CSSProperties } from "react";

export function LoadingMark({ label }: { label: string }) {
  return <span className="loading-mark" role="status" aria-label={label} />;
}

export function SkeletonLine({ width = "70%" }: { width?: string }) {
  return (
    <span className="skeleton-line" style={{ width }} aria-hidden="true" />
  );
}

export function SkeletonRows({
  label,
  count = 3,
  detail = false,
  className = "",
}: {
  label?: string;
  count?: number;
  detail?: boolean;
  className?: string;
}) {
  return (
    <div
      className={`skeleton-rows ${className}`}
      role={label ? "status" : undefined}
      aria-label={label}
    >
      {Array.from({ length: count }, (_, index) => (
        <div
          className="skeleton-row"
          key={index}
          aria-hidden="true"
          style={{ "--skeleton-index": index } as CSSProperties}
        >
          <span className="skeleton-icon" />
          <div className="skeleton-copy">
            <SkeletonLine width={["78%", "59%", "87%", "68%"][index % 4]} />
            {detail && <SkeletonLine width="31%" />}
          </div>
          <span className="skeleton-meta">
            <SkeletonLine width="100%" />
          </span>
        </div>
      ))}
    </div>
  );
}
