import { useOverlayExit } from "../hooks/useOverlayExit";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { usePopover } from "../hooks/usePopover";
import { inTauri } from "../lib/api";
import {
  ariaKeys,
  isWindows,
  shortcutLabel,
  shortcuts,
} from "../lib/shortcuts";
import { Icon, type IconName } from "./Icon";
import type { Project } from "../lib/types";
import { KeyHint } from "./KeyHint";
import { ProjectMark } from "./ProjectMark";
import { ContextMenu, type MenuItem } from "./Sidebar";
import { t } from "../lib/i18n";

export interface Crumb {
  label: string;
  /** The project a crumb names, shown with its mark. */
  project?: Project;
  onClick?: () => void;
}

export interface MenuEntry {
  label: string;
  keys?: string[];
  disabled?: boolean;
  onSelect: () => void;
}

/** The goal the board is open on, with its switching menu. */
export interface TopbarGoal {
  name: string;
  version: string | null;
  done: number;
  total: number;
  items: MenuItem[];
  search?: { label: string; empty: (query: string) => string };
}

/**
 * The thin bar across the whole window: traffic lights (drawn by macOS over the overlay title
 * bar), sidebar and history buttons, where you are, and the global actions, then the window
 * buttons on Windows, which has no system title bar here. Empty space drags the window.
 */
export function Topbar({
  sidebarExpanded,
  sidebarFixed = false,
  canBack,
  canForward,
  crumbs,
  goal,
  goalProject,
  createMenu,
  onToggleSidebar,
  onBack,
  onForward,
  onSearch,
  views,
  pages,
  hideSearch = false,
}: {
  sidebarExpanded: boolean;
  /** The sidebar stays in its rail here, so there is no expand button. */
  sidebarFixed?: boolean;
  canBack: boolean;
  canForward: boolean;
  crumbs: Crumb[];
  goal?: TopbarGoal;
  goalProject?: Project;
  createMenu: MenuEntry[];
  onToggleSidebar?: () => void;
  onBack: () => void;
  onForward: () => void;
  onSearch: () => void;
  /** The open project's pages, before the search. */
  views?: ReactNode;
  pages?: ReactNode;
  hideSearch?: boolean;
}) {
  const sidebarLabel = t(
    sidebarExpanded ? "Collapse sidebar" : "Expand sidebar",
  );
  return (
    <header
      className={`topbar ${pages ? "has-project-pages" : ""}`}
      data-tauri-drag-region
    >
      <div className="topbar-leading">
        <span className="traffic-space" data-tauri-drag-region />
        {!sidebarFixed && (
          <button
            type="button"
            className="icon-button window-button sidebar-button"
            onClick={onToggleSidebar}
            disabled={!onToggleSidebar}
            aria-label={sidebarLabel}
            aria-pressed={sidebarExpanded}
            aria-keyshortcuts={
              onToggleSidebar ? ariaKeys(shortcuts.sidebar) : undefined
            }
            data-tooltip={
              onToggleSidebar
                ? `${sidebarLabel}  ${shortcutLabel(shortcuts.sidebar)}`
                : undefined
            }
          >
            <Icon name="sidebar" size={16} />
            <KeyHint keys={shortcuts.sidebar} />
          </button>
        )}

        <button
          type="button"
          className="icon-button window-button"
          onClick={onBack}
          disabled={!canBack}
          aria-label={t("Back")}
          aria-keyshortcuts={ariaKeys(shortcuts.back)}
          data-tooltip={t("Back  {0}", [shortcutLabel(shortcuts.back)])}
        >
          <Icon name="chevronLeft" size={16} />
          <KeyHint keys={shortcuts.back} />
        </button>
        <button
          type="button"
          className="icon-button window-button forward-button"
          onClick={onForward}
          disabled={!canForward}
          aria-label={t("Forward")}
          aria-keyshortcuts={ariaKeys(shortcuts.forward)}
          data-tooltip={t("Forward  {0}", [shortcutLabel(shortcuts.forward)])}
        >
          <Icon name="chevronRight" size={16} />
          <KeyHint keys={shortcuts.forward} />
        </button>
        <span className="topbar-divider" aria-hidden="true" />
        <nav className="crumbs" aria-label={t("Local")} data-tauri-drag-region>
          {goal && goalProject && (
            <GoalCrumb goal={goal} project={goalProject} />
          )}
          {crumbs.map((crumb, index) => {
            const last = index === crumbs.length - 1;
            const content = (
              <>
                {crumb.project && <ProjectMark project={crumb.project} />}
                <span className="truncate" data-tooltip={crumb.label}>
                  {crumb.label}
                </span>
              </>
            );
            return (
              <span key={index} className="crumb-item">
                {index > 0 && (
                  <span className="crumb-sep" aria-hidden="true">
                    /
                  </span>
                )}
                {crumb.onClick && !last ? (
                  <button
                    type="button"
                    className={`crumb ${index === 0 ? "lead" : ""}`}
                    onClick={crumb.onClick}
                  >
                    {content}
                  </button>
                ) : (
                  <span
                    className={`crumb ${index === 0 ? "lead" : ""} ${last ? "current" : ""}`}
                    aria-current={last ? "page" : undefined}
                  >
                    {content}
                  </span>
                )}
              </span>
            );
          })}
        </nav>
      </div>
      {pages && <div className="topbar-project-pages">{pages}</div>}
      <div className="topbar-actions">
        {views}
        {!hideSearch && <TopbarSearch onSearch={onSearch} />}
        <MoreMenu entries={createMenu} label={t("Create")} icon="plus" />
        {isWindows && inTauri() && (
          <>
            <span className="topbar-divider" aria-hidden="true" />
            <WindowControls />
          </>
        )}
      </div>
    </header>
  );
}

export function TopbarSearch({ onSearch }: { onSearch: () => void }) {
  return (
    <button
      type="button"
      className="search-pill"
      onClick={onSearch}
      aria-label={t("Search")}
      aria-keyshortcuts={ariaKeys(shortcuts.search)}
    >
      <Icon name="search" size={14} />
      <span className="search-pill-label">{t("Search")}</span>
      <kbd>{shortcutLabel(shortcuts.search)}</kbd>
    </button>
  );
}

function GoalCrumb({ goal, project }: { goal: TopbarGoal; project: Project }) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  return (
    <span className="crumb-item topbar-goal-item">
      <button
        ref={trigger}
        type="button"
        className="crumb lead current goal-crumb"
        aria-haspopup="menu"
        aria-expanded={!!menu}
        aria-label={`${project.name} · ${t("Goal")}: ${goal.name}`}
        onClick={() => {
          if (menu) return setMenu(null);
          const rect = trigger.current!.getBoundingClientRect();
          setMenu({ x: rect.left, y: rect.bottom + 6 });
        }}
      >
        <ProjectMark project={project} />
        <span className="truncate">{project.name}</span>
        <span className="crumb-sep" aria-hidden="true">
          ·
        </span>
        <span className="goal-context truncate" data-tooltip={goal.name}>
          {goal.version ?? goal.name}
        </span>
        <Icon name="chevronDown" size={13} />
      </button>
      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          anchor={trigger}
          label={t("Goal")}
          search={goal.search}
          items={goal.items}
          onClose={(restoreFocus) => {
            if (restoreFocus) trigger.current?.focus();
            setMenu(null);
          }}
        />
      )}
    </span>
  );
}

/** Minimize, maximize or restore, and close, drawn like the system's own on Windows. */
function WindowControls() {
  const [maximized, setMaximized] = useState(false);
  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void import("@tauri-apps/api/window").then(async ({ getCurrentWindow }) => {
      const window = getCurrentWindow();
      const sync = () =>
        void window.isMaximized().then((value) => {
          if (!disposed) setMaximized(value);
        });
      sync();
      const fn = await window.onResized(sync);
      if (disposed) fn();
      else unlisten = fn;
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);
  const run = (action: "minimize" | "toggleMaximize" | "close") =>
    void import("@tauri-apps/api/window").then(({ getCurrentWindow }) =>
      getCurrentWindow()[action](),
    );
  return (
    <div className="window-controls">
      <button
        type="button"
        tabIndex={-1}
        aria-label={t("Minimize")}
        onClick={() => run("minimize")}
      >
        <svg viewBox="0 0 10 10" aria-hidden="true">
          <path d="M0 5.5h10" />
        </svg>
      </button>
      <button
        type="button"
        tabIndex={-1}
        aria-label={maximized ? t("Restore") : t("Maximize")}
        onClick={() => run("toggleMaximize")}
      >
        <svg viewBox="0 0 10 10" aria-hidden="true">
          {maximized ? (
            <path d="M2.5 2.5V.5h7v7h-2M.5 2.5h7v7h-7z" />
          ) : (
            <path d="M.5.5h9v9h-9z" />
          )}
        </svg>
      </button>
      <button
        type="button"
        tabIndex={-1}
        className="close"
        aria-label={t("Close")}
        onClick={() => run("close")}
      >
        <svg viewBox="0 0 10 10" aria-hidden="true">
          <path d="M.5.5l9 9M9.5.5l-9 9" />
        </svg>
      </button>
    </div>
  );
}

export function MoreMenu({
  entries,
  label = t("More options"),
  icon = "more",
}: {
  entries: MenuEntry[];
  label?: string;
  icon?: IconName;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const overlayRef = useOverlayExit(list);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const close = useCallback(() => setOpen(false), []);
  const { style, container } = usePopover(open, trigger, list, close, {
    minWidth: 230,
  });
  function pick(index: number) {
    if (entries[index]?.disabled) return;
    setOpen(false);
    trigger.current?.focus();
    entries[index]?.onSelect();
  }
  function keyDown(event: KeyboardEvent) {
    if (!open) {
      if (["ArrowDown", "Enter", " "].includes(event.key)) {
        event.preventDefault();
        setActive(0);
        setOpen(true);
      }
      return;
    }
    const last = entries.length - 1;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((index) => {
        for (let count = 0; count < entries.length; count++) {
          index = (index + step + entries.length) % entries.length;
          if (!entries[index].disabled) return index;
        }
        return index;
      });
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      setActive(event.key === "Home" ? 0 : last);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      pick(active);
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    } else if (event.key === "Tab") setOpen(false);
  }
  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={`icon-button ${open ? "active" : ""}`}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-activedescendant={open ? `more-${active}` : undefined}
        data-tooltip={open ? undefined : label}
        data-tooltip-align="end"
        onClick={() => {
          trigger.current?.focus();
          setActive(0);
          setOpen((value) => !value);
        }}
        onKeyDown={keyDown}
      >
        <Icon name={icon} size={16} />
      </button>
      {open &&
        container &&
        createPortal(
          <div
            ref={overlayRef}
            role="menu"
            aria-label={label}
            className="popover-list menu-list"
            style={style}
            onMouseDown={(event) => event.preventDefault()}
          >
            {entries.map((entry, index) => (
              <div
                key={entry.label}
                id={`more-${index}`}
                role="menuitem"
                aria-disabled={entry.disabled || undefined}
                className={`popover-option ${index === active ? "active" : ""}`}
                onMouseMove={() => setActive(index)}
                onClick={() => pick(index)}
              >
                <span className="popover-label">{entry.label}</span>
                {entry.keys && (
                  <kbd className="menu-keys">{shortcutLabel(entry.keys)}</kbd>
                )}
              </div>
            ))}
          </div>,
          container,
        )}
    </>
  );
}
