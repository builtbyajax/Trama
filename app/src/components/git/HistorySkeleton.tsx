import { useState, type ReactNode } from "react";

/** Keep the placeholder visible while the real content begins its entrance. */
export function HistorySkeleton({
  loading,
  children,
}: {
  loading: boolean;
  children: ReactNode;
}) {
  const [visible, setVisible] = useState(loading);
  if (loading && !visible) setVisible(true);
  if (!visible) return null;

  return (
    <div
      className={`history-skeleton${loading ? "" : " exiting"}`}
      inert={!loading}
      aria-hidden={loading ? undefined : true}
      onAnimationEnd={(event) => {
        if (!loading && event.target === event.currentTarget) setVisible(false);
      }}
    >
      {children}
    </div>
  );
}
