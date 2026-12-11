import { useOverlayExit } from "../hooks/useOverlayExit";
import {
  useCallback,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import { usePopover } from "../hooks/usePopover";
import { t } from "../lib/i18n";
import { Field } from "./Field";
import { Icon } from "./Icon";
import { ColorPicker } from "./ColorPicker";
import { projectHues } from "./Sidebar";
import {
  initialOf,
  projectIcons,
  ProjectMark,
  WorkspaceMark,
} from "./ProjectMark";

export function AppearancePicker({
  name,
  color,
  icon,
  onColor,
  onIcon,
  workspace = false,
}: {
  name: string;
  color: number | null;
  icon: string | null;
  onColor: (color: number) => void;
  onIcon: (icon: string | null) => void;
  workspace?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const overlayRef = useOverlayExit(popup);
  const id = useId();
  const focusInitial = useCallback((node: HTMLButtonElement | null) => {
    node?.focus();
  }, []);
  const close = useCallback(() => setOpen(false), []);
  const { style, container } = usePopover(open, trigger, popup, close, {
    minWidth: 236,
    maxHeight: 430,
    align: "end",
  });
  const selected = projectIcons.find((item) => item.name === icon);
  const choose = (value: string | null) => {
    onIcon(value);
  };
  const keys = (event: KeyboardEvent<HTMLDivElement>) => {
    if (
      ![
        "ArrowRight",
        "ArrowLeft",
        "ArrowUp",
        "ArrowDown",
        "Home",
        "End",
      ].includes(event.key)
    )
      return;
    const buttons = [
      ...event.currentTarget.querySelectorAll<HTMLButtonElement>("button"),
    ];
    const current = buttons.indexOf(
      document.activeElement as HTMLButtonElement,
    );
    const step =
      event.key === "ArrowRight"
        ? 1
        : event.key === "ArrowLeft"
          ? -1
          : event.key === "ArrowDown"
            ? 6
            : -6;
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? buttons.length - 1
          : (current + step + buttons.length) % buttons.length;
    event.preventDefault();
    buttons[next]?.focus();
  };
  return (
    <section className="appearance-picker">
      <h3>{t("Appearance")}</h3>
      <div className="appearance-row">
        {workspace ? (
          <WorkspaceMark name={name} color={color} icon={icon} large />
        ) : (
          <ProjectMark
            name={name}
            icon={icon}
            color={color === null ? undefined : projectHues[color]}
            size="large"
          />
        )}
        <div className="appearance-description">
          <strong>{name.trim() || t("Name's initial")}</strong>
          <span>{selected?.label ?? t("The initial follows the name.")}</span>
        </div>
        <button
          ref={trigger}
          type="button"
          className="button ghost"
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls={open ? id : undefined}
          onClick={() => {
            setOpen(!open);
          }}
        >
          <Icon name="layoutGrid" size={14} />
          <span className="button-label">{t("Choose icon")}</span>
        </button>
      </div>
      <Field label={t("Accent color")}>
        {({ id, labelId }) => (
          <ColorPicker
            id={id}
            labelId={labelId}
            value={color}
            onChange={onColor}
          />
        )}
      </Field>
      <p className="muted small">
        {t("The color identifies the selected space or project.")}
      </p>
      {open &&
        container &&
        createPortal(
          <div
            ref={overlayRef}
            id={id}
            style={style}
            className="appearance-popover"
            role="dialog"
            aria-label={t("Choose icon")}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                event.stopPropagation();
                close();
                trigger.current?.focus();
              }
            }}
          >
            <header>
              <button
                ref={focusInitial}
                type="button"
                className="appearance-initial"
                aria-pressed={icon === null}
                onClick={() => choose(null)}
              >
                <span>{initialOf(name)}</span>
                <span className="button-label">{t("Use initial")}</span>
                <Icon name="check" size={14} />
              </button>
              <button
                type="button"
                className="icon-button small"
                aria-label={t("Close")}
                onClick={() => {
                  close();
                  trigger.current?.focus();
                }}
              >
                <Icon name="close" size={14} />
              </button>
            </header>
            <div className="appearance-icon-grid" onKeyDown={keys}>
              {projectIcons.map((item) => (
                <button
                  key={item.name}
                  type="button"
                  className="icon-option"
                  aria-label={item.label}
                  aria-pressed={icon === item.name}
                  data-tooltip={item.label}
                  onClick={() => choose(item.name)}
                >
                  <Icon name={item.name} size={17} />
                </button>
              ))}
            </div>
          </div>,
          container,
        )}
    </section>
  );
}
