import { useOverlayExit } from "../hooks/useOverlayExit";
import {
  useEffect,
  useRef,
  type ReactNode,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import { Icon } from "./Icon";
import { usesWindowControls, WindowControls } from "./WindowControls";
import { t } from "../lib/i18n";
export function trapDialogTab(event: KeyboardEvent<HTMLDialogElement>) {
  if (event.key !== "Tab") return;
  const items = [
    ...event.currentTarget.querySelectorAll<HTMLElement>(
      "button:not([disabled]),input:not([disabled]),textarea:not([disabled]),select:not([disabled]),a[href],[tabindex]:not([tabindex='-1'])",
    ),
  ].filter((item) => item.getClientRects().length > 0 && item.tabIndex >= 0);
  if (!items.length) return;
  event.preventDefault();
  const index = items.indexOf(document.activeElement as HTMLElement);
  const next =
    index < 0
      ? event.shiftKey
        ? items.length - 1
        : 0
      : (index + (event.shiftKey ? -1 : 1) + items.length) % items.length;
  items[next].focus();
}

/**
 * Modal dialog with a fixed header. Content is usually a `.modal-form` whose `.modal-body`
 * scrolls while `.modal-footer` keeps the actions reachable on short windows.
 */
export function Modal({
  title,
  children,
  headerActions,
  onClose,
  className = "",
  hideClose = false,
}: {
  title: string;
  children: ReactNode;
  headerActions?: ReactNode;
  onClose: () => void;
  className?: string;
  hideClose?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const overlayRef = useOverlayExit(ref);
  // Escape handled and stopped by an inner list must not close the dialog. Chromium honours
  // preventDefault on the key; WebKit still fires `cancel`, so the key's path is remembered.
  const escape = useRef<"inner" | "dialog" | null>(null);
  // A click outside closes only when it also started outside: dragging a text selection out
  // of a field ends on the backdrop and must keep the dialog open.
  const pressedOutside = useRef(false);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    // A native dialog makes the board inert, but its backdrop can still forward wheel scroll.
    const wheel = (event: WheelEvent) => {
      event.stopPropagation();
      const canScroll = event.composedPath().some((node) => {
        if (
          !(node instanceof HTMLElement) ||
          node === dialog ||
          !dialog?.contains(node)
        )
          return false;
        const style = getComputedStyle(node);
        return (
          (/(auto|scroll)/.test(style.overflowY) &&
            ((event.deltaY < 0 && node.scrollTop > 0) ||
              (event.deltaY > 0 &&
                node.scrollTop + node.clientHeight < node.scrollHeight))) ||
          (/(auto|scroll)/.test(style.overflowX) &&
            ((event.deltaX < 0 && node.scrollLeft > 0) ||
              (event.deltaX > 0 &&
                node.scrollLeft + node.clientWidth < node.scrollWidth)))
        );
      });
      if (!canScroll) event.preventDefault();
    };
    dialog?.addEventListener("wheel", wheel, { passive: false });
    // Without a marked field the dialog itself takes focus: no button starts highlighted,
    // and Tab reaches the actions from there.
    (dialog?.querySelector<HTMLElement>("[data-autofocus]") ?? dialog)?.focus();
    return () => {
      dialog?.removeEventListener("wheel", wheel);
      dialog?.close();
    };
  }, []);
  return (
    <dialog
      ref={overlayRef}
      className={`modal ${className}`}
      tabIndex={-1}
      onKeyDownCapture={(event) => {
        if (event.key === "Escape") escape.current = "inner";
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") escape.current = "dialog";
        trapDialogTab(event);
      }}
      onKeyUpCapture={() => {
        escape.current = null;
      }}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        const handledInside = escape.current === "inner";
        escape.current = null;
        if (!handledInside) onClose();
      }}
      onPointerDown={(event) => {
        pressedOutside.current = outside(event);
      }}
      onClick={(event) => {
        if (pressedOutside.current && outside(event)) onClose();
        pressedOutside.current = false;
      }}
    >
      {usesWindowControls() && (
        <div className="modal-caption" data-overlay-motion>
          <WindowControls />
        </div>
      )}
      <header className="modal-head">
        <h2>{title}</h2>
        {headerActions}
        {!hideClose && (
          <button
            type="button"
            className="icon-button"
            aria-label={t("Close")}
            onClick={onClose}
          >
            <Icon name="close" size={14} />
          </button>
        )}
      </header>
      {children}
    </dialog>
  );
}

export function ModalActions({
  onCancel,
  leading,
  children,
}: {
  onCancel?: () => void;
  leading?: ReactNode;
  children: ReactNode;
}) {
  return (
    <footer className="modal-footer">
      <span className="footer-hint">{leading}</span>
      {onCancel && (
        <button type="button" className="button ghost" onClick={onCancel}>
          <span className="button-label">{t("Cancel")}</span>
        </button>
      )}
      {children}
    </footer>
  );
}

// The backdrop belongs to the dialog element, so it is told apart by the click's position.
function outside(event: MouseEvent<HTMLDialogElement>) {
  if (event.target !== event.currentTarget) return false;
  const rect = event.currentTarget.getBoundingClientRect();
  return (
    event.clientX < rect.left ||
    event.clientX > rect.right ||
    event.clientY < rect.top ||
    event.clientY > rect.bottom
  );
}
