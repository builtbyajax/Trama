import type { ComponentProps } from "react";

type PendingButtonProps = Omit<ComponentProps<"button">, "aria-busy"> & {
  pending: boolean;
  pendingLabel: string;
};

export function PendingButton({
  pending,
  pendingLabel,
  disabled,
  type = "button",
  children,
  ...props
}: PendingButtonProps) {
  return (
    <button
      {...props}
      type={type}
      disabled={disabled || pending}
      aria-busy={pending}
    >
      <span className="pending-button-labels">
        <span className="pending-button-idle" aria-hidden={pending}>
          {children}
        </span>
        <span className="pending-button-label" aria-hidden={!pending}>
          <span className="pending-button-dots" aria-hidden="true">
            <span />
            <span />
            <span />
          </span>
          <span className="button-label">{pendingLabel}</span>
        </span>
      </span>
    </button>
  );
}
