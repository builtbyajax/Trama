import { useOverlayExit } from "../hooks/useOverlayExit";
import {
  useCallback,
  useRef,
  useState,
  ViewTransition,
  type KeyboardEvent,
  type PointerEventHandler,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { usePopover } from "../hooks/usePopover";
import { ariaKeys, shortcutLabel, shortcuts } from "../lib/shortcuts";
import { Icon, type IconName } from "./Icon";
import type { Project } from "../lib/types";
import { KeyHint } from "./KeyHint";
import { ProjectMark } from "./ProjectMark";
import { usesWindowControls, WindowControls } from "./WindowControls";
import { ContextMenu, type MenuItem } from "./Sidebar";
import { t } from "../lib/i18n";
import { RollingTitle } from "./RollingTitle";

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
  hint?: string;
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
  globalNavigation,
  onSidebarPointerEnter,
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
  globalNavigation?: { open: boolean; toggle: () => void };
  onSidebarPointerEnter?: PointerEventHandler<HTMLButtonElement>;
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
  const showWindowControls = usesWindowControls();
  const projectCrumb = crumbs[0]?.project ? crumbs[0] : undefined;
  const project = goal ? goalProject : projectCrumb?.project;
  const trail = projectCrumb ? crumbs.slice(1) : crumbs;
  const projectAnchor = useRef<HTMLSpanElement>(null);
  return (
    <header
      className={`topbar ${pages ? "has-project-pages" : ""}`}
      data-tauri-drag-region="deep"
    >
      <div className="topbar-leading">
        <span className="traffic-space" />
        {!sidebarFixed && (
          <button
            type="button"
            className="icon-button window-button sidebar-button"
            onClick={onToggleSidebar}
            onPointerEnter={onSidebarPointerEnter}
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
        {globalNavigation && (
          <button
            type="button"
            className="icon-button window-button"
            aria-label={t("Toggle global navigation")}
            aria-pressed={globalNavigation.open}
            aria-keyshortcuts={ariaKeys(shortcuts.globalNavigation)}
            data-tooltip={`${t("Toggle global navigation")}  ${shortcutLabel(shortcuts.globalNavigation)}`}
            onClick={globalNavigation.toggle}
          >
            <Icon name="compass" size={16} />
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
        <nav className="crumbs" aria-label={t("Local")}>
          {project && (
            <ViewTransition
              default="none"
              enter="topbar-crumb-in"
              exit="topbar-crumb-out"
            >
              <span className="crumb-item project-crumb-item">
                <span
                  ref={projectAnchor}
                  className="crumb lead project-crumb"
                  aria-current={
                    !goal && trail.length === 0 ? "page" : undefined
                  }
                >
                  <ProjectMark project={project} />
                  <RollingTitle label={project.name} />
                  {goal ? (
                    <ViewTransition
                      default="none"
                      enter="topbar-crumb-in"
                      exit="topbar-crumb-out"
                    >
                      <GoalCrumb
                        goal={goal}
                        project={project}
                        anchor={projectAnchor}
                      />
                    </ViewTransition>
                  ) : (
                    trail.length > 0 &&
                    projectCrumb?.onClick && (
                      <button
                        type="button"
                        className="project-crumb-link"
                        aria-label={project.name}
                        onClick={projectCrumb.onClick}
                      />
                    )
                  )}
                </span>
              </span>
            </ViewTransition>
          )}
          {trail.map((crumb, index) => {
            const last = index === trail.length - 1;
            const lead = index === 0 && !project;
            const content = <RollingTitle label={crumb.label} />;
            return (
              <ViewTransition
                key={index}
                default="none"
                enter="topbar-crumb-in"
                exit="topbar-crumb-out"
              >
                <span className="crumb-item">
                  {(index > 0 || projectCrumb) && (
                    <span className="crumb-sep" aria-hidden="true">
                      /
                    </span>
                  )}
                  {crumb.onClick && !last ? (
                    <button
                      type="button"
                      className={`crumb ${lead ? "lead" : ""}`}
                      onClick={crumb.onClick}
                    >
                      {content}
                    </button>
                  ) : (
                    <span
                      className={`crumb ${lead ? "lead" : ""} ${last ? "current" : ""}`}
                      aria-current={last ? "page" : undefined}
                    >
                      {content}
                    </span>
                  )}
                </span>
              </ViewTransition>
            );
          })}
        </nav>
      </div>
      {pages && <div className="topbar-project-pages">{pages}</div>}
      <div className="topbar-actions">
        {views}
        {!hideSearch && <TopbarSearch onSearch={onSearch} />}
        <MoreMenu
          entries={createMenu}
          label={t("Create")}
          icon="plus"
          align={showWindowControls ? "end" : "start"}
        />
        {showWindowControls && (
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

function GoalCrumb({
  goal,
  project,
  anchor,
}: {
  goal: TopbarGoal;
  project: Project;
  anchor: RefObject<HTMLSpanElement | null>;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  return (
    <span className="goal-crumb-suffix">
      <button
        ref={trigger}
        type="button"
        className="goal-crumb"
        aria-haspopup="menu"
        aria-expanded={!!menu}
        aria-label={`${project.name} · ${t("Goal")}: ${goal.name}`}
        onClick={() => {
          if (menu) return setMenu(null);
          const rect = anchor.current?.getBoundingClientRect();
          if (rect) setMenu({ x: rect.left, y: rect.bottom + 6 });
        }}
      >
        <span className="crumb-sep" aria-hidden="true">
          ·
        </span>
        <RollingTitle
          className="goal-context"
          label={goal.version ?? goal.name}
          tooltip={goal.name}
        />
        <Icon name="chevronDown" size={13} />
      </button>
      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          anchor={anchor}
          className="topbar-popover"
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

export function MoreMenu({
  entries,
  label = t("More options"),
  icon = "more",
  align = "start",
}: {
  entries: MenuEntry[];
  label?: string;
  icon?: IconName;
  align?: "start" | "end";
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const overlayRef = useOverlayExit(list);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const close = useCallback(() => setOpen(false), []);
  const { style, container } = usePopover(open, trigger, list, close, {
    align,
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
            className={`popover-list menu-list${trigger.current?.closest(".sidebar") ? " sidebar-popover" : ""}${trigger.current?.closest(".topbar") ? " topbar-popover" : ""}`}
            style={style}
            onMouseDown={(event) => event.preventDefault()}
          >
            <div className="popover-rows" role="presentation">
              {entries.map((entry, index) => (
                <div
                  key={entry.label}
                  id={`more-${index}`}
                  role="menuitem"
                  aria-label={entry.hint ? entry.label : undefined}
                  aria-describedby={
                    entry.hint ? `more-${index}-hint` : undefined
                  }
                  aria-disabled={entry.disabled || undefined}
                  className={`popover-option ${index === active ? "active" : ""}`}
                  onMouseMove={() => setActive(index)}
                  onClick={() => pick(index)}
                >
                  <span className="popover-label">
                    {entry.label}
                    {entry.hint && (
                      <small
                        className="more-menu-hint"
                        id={`more-${index}-hint`}
                      >
                        {entry.hint}
                      </small>
                    )}
                  </span>
                  {!entry.hint && entry.keys && (
                    <kbd className="menu-keys">{shortcutLabel(entry.keys)}</kbd>
                  )}
                </div>
              ))}
            </div>
          </div>,
          container,
        )}
    </>
  );
}
