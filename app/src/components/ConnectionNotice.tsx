import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { usePopover } from "../hooks/usePopover";
import { t } from "../lib/i18n";
import { useReducedMotion } from "../hooks/useReducedMotion";
import { Icon, type IconName } from "./Icon";

export type NoticeTone = "info" | "progress" | "warning" | "error" | "success";
const symbols = {
  info: "download",
  progress: "spinner",
  warning: "warning",
  error: "close",
  success: "check",
} as const;

export function ConnectionNotice({
  message: incomingMessage,
  onRefresh,
  centered = false,
  tone: incomingTone = "warning",
  action: incomingAction,
  extraActions,
  label,
}: {
  extraActions?: ReactNode;
  label?: string;
  centered?: boolean;
  tone?: NoticeTone;
  action?: {
    label: string;
    icon?: IconName;
    onClick: () => void;
    showLabel?: boolean;
  };
  message: string;
  onRefresh?: () => Promise<unknown>;
}) {
  const [displayed, setDisplayed] = useState({
    message: incomingMessage,
    tone: incomingTone,
    action: incomingAction,
  });
  const { message, tone, action } = displayed;
  const [phase, setPhase] = useState<"idle" | "out" | "in">("idle");
  const showActionLabel = action?.showLabel || (!action && tone === "info");
  const [open, setOpen] = useState(true);
  const [dismissed, setDismissed] = useState(false);
  const [present, setPresent] = useState(true);
  const reduceMotion = useReducedMotion();
  useEffect(() => {
    const next = {
      message: incomingMessage,
      tone: incomingTone,
      action: incomingAction,
    };
    const changed =
      message !== incomingMessage ||
      tone !== incomingTone ||
      action?.label !== incomingAction?.label ||
      action?.icon !== incomingAction?.icon ||
      action?.showLabel !== incomingAction?.showLabel;
    if (!changed) {
      setPhase("idle");
      return;
    }
    if (dismissed) {
      setDismissed(false);
      setOpen(true);
    }
    if (!open || !present || reduceMotion) {
      setDisplayed(next);
      setPhase("idle");
      return;
    }
    setPhase("out");
    let finish: ReturnType<typeof setTimeout>;
    const swap = setTimeout(() => {
      setDisplayed(next);
      setPhase("in");
      finish = setTimeout(() => setPhase("idle"), 200);
    }, 120);
    return () => {
      clearTimeout(swap);
      clearTimeout(finish);
    };
  }, [
    incomingMessage,
    incomingTone,
    incomingAction?.label,
    incomingAction?.icon,
    incomingAction?.showLabel,
    open,
    present,
    reduceMotion,
  ]);
  const [busy, setBusy] = useState(false);
  const refreshIcon = useRef<HTMLSpanElement>(null);
  const spin = useRef<Animation | null>(null);
  useEffect(() => () => spin.current?.cancel(), []);
  const anchor = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => {
    const closeOther = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== id) setOpen(false);
    };
    window.addEventListener("trama:notice-open", closeOther);
    return () => window.removeEventListener("trama:notice-open", closeOther);
  }, [id]);
  useEffect(() => {
    if (open)
      window.dispatchEvent(
        new CustomEvent("trama:notice-open", { detail: id }),
      );
  }, [open, id]);
  const dismiss = useCallback(() => setOpen(false), []);
  const { style, container } = usePopover(present, anchor, popup, dismiss, {
    fitContent: true,
    maxHeight: 300,
    align: centered ? "center" : "end",
  });
  useLayoutEffect(() => {
    if (!present || !container || !popup.current || reduceMotion) return;
    const animation = popup.current.animate(
      [
        { opacity: 0, transform: "translateY(-6px)" },
        { opacity: 1, transform: "translateY(0)" },
      ],
      { duration: 240, easing: "cubic-bezier(.2,.8,.2,1)" },
    );
    return () => animation.cancel();
  }, [present, container, reduceMotion]);
  useEffect(() => {
    if (open) {
      setPresent(true);
      return;
    }
    const timer = window.setTimeout(
      () => setPresent(false),
      reduceMotion ? 0 : 160,
    );
    return () => window.clearTimeout(timer);
  }, [open, reduceMotion]);
  return (
    <>
      {(!dismissed || present) && (
        <button
          ref={anchor}
          type="button"
          className="connection-indicator"
          data-tone={tone}
          data-exiting={dismissed || undefined}
          disabled={dismissed}
          aria-hidden={dismissed || undefined}
          data-centered={centered || undefined}
          aria-label={label ?? t("Connection notice")}
          aria-expanded={open}
          aria-controls={open ? id : undefined}
          data-tooltip={open ? undefined : message}
          onClick={() => setOpen((value) => !value)}
        >
          <span key={tone} className="connection-symbol">
            <Icon name={symbols[tone]} size={15} />
          </span>
        </button>
      )}
      {present &&
        container &&
        createPortal(
          <div
            ref={popup}
            id={id}
            className={`connection-notice${anchor.current?.closest(".topbar") ? " topbar-popover" : ""}`}
            data-tone={tone}
            data-state={open ? "open" : "closed"}
            data-transition={phase}
            aria-hidden={!open || phase === "out"}
            style={{
              ...style,
              transformOrigin: centered ? "top center" : "top right",
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.stopPropagation();
                dismiss();
                anchor.current?.focus();
              }
            }}
          >
            <div className="connection-notice-body">
              <p
                role={
                  tone === "error" || tone === "warning" ? "alert" : "status"
                }
              >
                <span className="connection-message">{message}</span>
              </p>
              {tone !== "progress" && (
                <button
                  type="button"
                  className={`icon-button connection-refresh ${showActionLabel ? "connection-labeled-action" : ""}`}
                  aria-label={
                    action?.label ??
                    (tone === "success"
                      ? t("Close")
                      : tone === "info"
                        ? t("Install")
                        : t("Refresh"))
                  }
                  data-tooltip={
                    action?.label ??
                    (tone === "success"
                      ? t("Close")
                      : tone === "info"
                        ? t("Install")
                        : t("Refresh"))
                  }
                  disabled={busy || phase === "out"}
                  aria-busy={busy}
                  onClick={async (event) => {
                    if (action) {
                      incomingAction?.onClick();
                      return;
                    }
                    if (tone === "success") {
                      setDismissed(true);
                      dismiss();
                      return;
                    }
                    if (busy) return;
                    if (!reduceMotion) {
                      event.currentTarget.animate(
                        [
                          { transform: "scale(1)" },
                          { transform: "scale(.94)" },
                          { transform: "scale(1)" },
                        ],
                        { duration: 180, easing: "ease-out" },
                      );
                    }
                    setBusy(true);
                    if (!reduceMotion && refreshIcon.current) {
                      spin.current = refreshIcon.current.animate(
                        [
                          { transform: "rotate(0deg)" },
                          { transform: "rotate(360deg)" },
                        ],
                        {
                          duration: 1000,
                          iterations: Infinity,
                          easing: "linear",
                        },
                      );
                    }
                    try {
                      await onRefresh?.();
                    } finally {
                      const animation = spin.current;
                      if (animation && animation.playState !== "idle") {
                        const elapsed = Number(animation.currentTime ?? 0);
                        animation.effect?.updateTiming({
                          iterations: Math.max(1, Math.ceil(elapsed / 1000)),
                        });
                        await animation.finished.catch(() => undefined);
                        animation.cancel();
                      }
                      spin.current = null;
                      setBusy(false);
                    }
                  }}
                >
                  {(busy || (action ? action.icon : tone !== "info")) && (
                    <span
                      ref={refreshIcon}
                      className="connection-refresh-symbol"
                    >
                      <Icon
                        name={
                          busy
                            ? "spinner"
                            : (action?.icon ??
                              (tone === "success"
                                ? "close"
                                : tone === "info"
                                  ? "download"
                                  : "refresh"))
                        }
                        size={15}
                      />
                    </span>
                  )}
                  {showActionLabel && (
                    <span>{action?.label ?? t("Install")}</span>
                  )}
                </button>
              )}
            </div>
            {extraActions && tone !== "progress" && (
              <div className="connection-extra-actions">{extraActions}</div>
            )}
          </div>,
          container,
        )}
    </>
  );
}
