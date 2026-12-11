import { useOverlayExit } from "../hooks/useOverlayExit";
import { attachScrollFade } from "../hooks/scrollFade";
import {
  Fragment,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type CSSProperties,
  type MouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { taskCountLabel, type Project } from "../lib/types";
import {
  ariaKeys,
  projectShortcut,
  shortcutLabel,
  shortcuts,
} from "../lib/shortcuts";
import { Icon, type IconName } from "./Icon";
import { KeyHint } from "./KeyHint";
import { AgentBot } from "./AgentBot";
import {
  agentColor,
  presenceTitle,
  shortName,
  useAgentProfiles,
} from "../lib/agents";
import { ProjectMark } from "./ProjectMark";
import { locale, t } from "../lib/i18n";
import {
  SIDEBAR_MAX_WIDTH,
  SIDEBAR_MIN_WIDTH,
} from "../hooks/useSidebarLayout";
import type { PreferencesSection } from "./Preferences";

export type Destination =
  | { kind: "overview" }
  | { kind: "archive" }
  | { kind: "notes" }
  | { kind: "agents"; id?: string }
  | { kind: "preferences"; section?: PreferencesSection }
  | { kind: "project"; id: string };

export const sidebarWorkItems = [
  {
    kind: "overview",
    icon: "overview",
    label: "Overview",
    keys: shortcuts.overview,
  },
  {
    kind: "archive",
    icon: "archive",
    label: "Archive",
    keys: shortcuts.archive,
  },
  { kind: "notes", icon: "vault", label: "Vaults", keys: shortcuts.notes },
  { kind: "agents", icon: "bot", label: "Agents", keys: undefined },
] as const;

interface SidebarProps {
  projects: Project[];
  /** Open tasks (not done) per project id. */
  reviewCounts: Record<string, number>;
  agentCounts: Record<string, number>;
  workingCount: number;
  updateAvailable?: boolean;
  destination: Destination;
  onNavigate: (destination: Destination) => void;
  onAddProject: () => void;
  onEditProject: (project: Project) => void;
  onDeleteProject: (project: Project) => void;
  onMoveProject: (project: Project) => void;
  /** The workspace switcher, above everything else. */
  workspace?: ReactNode;
  onShortcuts: () => void;
  /** Icons only, with names in tooltips. The sidebar starts here and can expand. */
  rail?: boolean;
  collapsed?: boolean;
  preview?: boolean;
  /** The expanded width, dragged from the sidebar's edge and remembered by the app. */
  width?: number;
  onWidth?: (width: number) => void;
  /** The pointer resting on the open project's mark in the rail: shows its hidden notes list. */
  onPeek?: () => void;
  onPeekLeave?: () => void;
  /** On a project's Notes, the sidebar holds its notes list instead of the navigation. */
  historyHost?: (element: HTMLDivElement | null) => void;
  notes?: {
    project: Project;
    /** Where the notes list is drawn. */
    host: (element: HTMLDivElement | null) => void;
    onBack: () => void;
  };
}

// Project swatches stay clear of blue (you) and purple (the agent).
export const projectHues = [
  "#E8B665",
  "#7FCF9B",
  "#EE8D7E",
  "#6CC8D6",
  "#E79AC2",
  "#C8C27A",
  "#B69ADF",
  "#86B3EC",
  "#7DCBB5",
  "#94CC9E",
  "#D0B395",
  "#ADADB9",
];
export const projectColor = (project?: Project) =>
  projectHues[(project?.color ?? 0) % projectHues.length];

/**
 * Navigation on the window background, beside the content island. It starts as a fixed rail of
 * icons and expands on demand; its right edge can be dragged between the minimum and maximum.
 */
export function Sidebar({
  projects,
  reviewCounts,
  agentCounts,
  workingCount,
  updateAvailable = false,
  destination,
  onNavigate,
  onAddProject,
  onEditProject,
  onDeleteProject,
  onMoveProject,
  workspace,
  onShortcuts,
  rail = false,
  collapsed = false,
  preview = false,
  width = 232,
  onWidth,
  onPeek,
  onPeekLeave,
  notes,
  historyHost,
}: SidebarProps) {
  const [ownWidth, setOwnWidth] = useState(width);
  const widthRef = useRef(ownWidth);
  useEffect(() => {
    setOwnWidth(width);
    widthRef.current = width;
  }, [width]);
  const resize = (next: number) => {
    const clamp = Math.min(
      SIDEBAR_MAX_WIDTH,
      Math.max(SIDEBAR_MIN_WIDTH, Math.round(next)),
    );
    setOwnWidth(clamp);
    widthRef.current = clamp;
  };
  const startResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = ownWidth;
    document.body.classList.add("resizing-sidebar");
    const move = (pointer: PointerEvent) =>
      resize(startWidth + pointer.clientX - startX);
    const end = () => {
      window.removeEventListener("pointermove", move);
      document.body.classList.remove("resizing-sidebar");
      onWidth?.(widthRef.current);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end, { once: true });
  };
  const resizeWithKeys = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 24 : 8;
    let next = widthRef.current;
    if (event.key === "ArrowLeft") next -= step;
    else if (event.key === "ArrowRight") next += step;
    else if (event.key === "Home") next = SIDEBAR_MIN_WIDTH;
    else if (event.key === "End") next = SIDEBAR_MAX_WIDTH;
    else return;
    event.preventDefault();
    resize(next);
    onWidth?.(widthRef.current);
  };
  const [menu, setMenu] = useState<{
    project: Project;
    x: number;
    y: number;
    trigger: HTMLElement;
  } | null>(null);
  const connected = [...useAgentProfiles().values()].filter(
    (p) => p.presence !== "offline",
  );
  // Seven fit a row; past two rows, the last face gives way to a count.
  const faces = connected.length > 14 ? connected.slice(0, 13) : connected;
  const hidden = connected.slice(faces.length);
  const active = connected.filter((p) => p.presence === "active").length;
  // The rail has room for one face: a working agent before a stopped one, the latest first.
  const lead = [...connected].sort(
    (a, b) =>
      Number(b.presence === "active") - Number(a.presence === "active") ||
      b.activeAt - a.activeAt,
  )[0];
  const agentLine =
    workingCount === 1
      ? t("The agent is on 1 task")
      : t("The agent is on {0} tasks", [workingCount]);
  return (
    <nav
      className={`sidebar ${rail ? "rail" : ""} ${collapsed ? "is-collapsed" : ""} ${preview ? "is-preview" : ""}`}
      aria-label={t("Navigation")}
      inert={collapsed && !preview}
      style={
        rail
          ? undefined
          : ({ "--sidebar-size": `${ownWidth}px` } as CSSProperties)
      }
    >
      {!rail && !collapsed && (
        <div
          className="sidebar-resizer"
          role="separator"
          aria-orientation="vertical"
          aria-label={t("Resize sidebar")}
          aria-valuemin={SIDEBAR_MIN_WIDTH}
          aria-valuemax={SIDEBAR_MAX_WIDTH}
          aria-valuenow={Math.round(ownWidth)}
          tabIndex={0}
          data-tooltip={t("Drag to resize")}
          onPointerDown={startResize}
          onKeyDown={resizeWithKeys}
        />
      )}
      {historyHost && !rail ? (
        <div className="sidebar-history" ref={historyHost} />
      ) : notes && !rail ? (
        <>
          <div className="sidebar-notes" ref={notes.host} />
        </>
      ) : (
        <>
          {workspace}
          {!rail && (
            <div className="sidebar-section">
              <span>{t("Work")}</span>
            </div>
          )}
          <div className="sidebar-group">
            {sidebarWorkItems.map(({ kind, icon, label, keys }) => (
              <NavItem
                key={kind}
                rail={rail}
                icon={icon}
                label={t(label)}
                target={kind === "archive" ? kind : undefined}
                keys={keys}
                count={
                  kind === "agents" ? connected.length || undefined : undefined
                }
                selected={destination.kind === kind}
                onClick={() => onNavigate({ kind })}
              />
            ))}
          </div>

          <div className="sidebar-section">
            <span>{t("Projects")}</span>
            <button
              type="button"
              className="icon-button small"
              aria-label={t("Add project")}
              aria-keyshortcuts={ariaKeys(shortcuts.newProject)}
              data-tooltip={t("Add project  {0}", [
                shortcutLabel(shortcuts.newProject),
              ])}
              onClick={onAddProject}
            >
              <Icon name="plus" size={13} />
            </button>
          </div>
          <div className="sidebar-group grow scroll">
            {projects.map((project, index) => {
              const open =
                destination.kind === "project" && destination.id === project.id;
              return (
                <Fragment key={project.id}>
                  <NavItem
                    rail={rail}
                    onHover={open ? onPeek : undefined}
                    onLeave={open ? onPeekLeave : undefined}
                    label={project.name}
                    keys={projectShortcut(index)}
                    signal={
                      reviewCounts[project.id] > 0 ? (
                        <span className="project-signals">
                          <span className="project-review-count">
                            {reviewCounts[project.id]}
                          </span>
                        </span>
                      ) : agentCounts[project.id] > 0 ? (
                        <span className="project-signals">
                          <span className="project-agent-dot" />
                        </span>
                      ) : undefined
                    }
                    signalLabel={
                      reviewCounts[project.id] || agentCounts[project.id]
                        ? [
                            reviewCounts[project.id]
                              ? t("{0} waiting for you", [
                                  reviewCounts[project.id],
                                ])
                              : "",
                            agentCounts[project.id]
                              ? agentCounts[project.id] === 1
                                ? t("Agent working on 1 task")
                                : t("Agent working on {0} tasks", [
                                    agentCounts[project.id],
                                  ])
                              : "",
                          ]
                            .filter(Boolean)
                            .join(", ")
                        : undefined
                    }
                    railSignal={
                      reviewCounts[project.id]
                        ? "review"
                        : agentCounts[project.id]
                          ? "agent"
                          : undefined
                    }
                    leading={<ProjectMark project={project} />}
                    menuOpen={menu?.project.id === project.id}
                    onContextMenu={(event) => {
                      event.preventDefault();
                      const rect = event.currentTarget.getBoundingClientRect();
                      // The context-menu key reports no pointer position; open under the row then.
                      const keyboard =
                        event.clientX === 0 && event.clientY === 0;
                      setMenu({
                        project,
                        x: keyboard ? rect.left + 12 : event.clientX,
                        y: keyboard ? rect.bottom : event.clientY,
                        trigger: event.currentTarget,
                      });
                    }}
                    selected={open}
                    onClick={() =>
                      onNavigate({ kind: "project", id: project.id })
                    }
                  />
                </Fragment>
              );
            })}
            {projects.length === 0 && (
              <button
                type="button"
                className="sidebar-empty"
                onClick={onAddProject}
              >
                <DashedOutline />
                <span className="button-label">
                  {t("Add your first project")}
                </span>
              </button>
            )}
          </div>

          {connected.length > 0 ? (
            <div
              className={`agent-status ${rail ? "rail-faces" : "sessions"}`}
              role="status"
              aria-label={t("Connected agents")}
            >
              {rail && lead ? (
                <>
                  <button
                    type="button"
                    className={`agent-face ${lead.presence}`}
                    aria-label={`${lead.displayName} · ${presenceTitle[lead.presence]}`}
                    data-tooltip={`${shortName(lead.displayName)} · ${presenceTitle[lead.presence]}`}
                    data-tooltip-side="right"
                    style={hopTiming(lead.id)}
                    onClick={() => onNavigate({ kind: "agents", id: lead.id })}
                  >
                    <AgentBot
                      shape={lead.shape}
                      eyes={lead.presence === "idle" ? "sleepy" : lead.eyes}
                      color={agentColor(lead)}
                      size={20}
                    />
                    {lead.presence === "idle" && (
                      <span className="face-z" aria-hidden="true">
                        z
                      </span>
                    )}
                  </button>
                  {connected.length > 1 && (
                    <button
                      type="button"
                      className="agent-face more"
                      onClick={() => onNavigate({ kind: "agents" })}
                      aria-label={t("{0} more agents", [connected.length - 1])}
                      data-tooltip={t("{0} more agents", [
                        connected.length - 1,
                      ])}
                      data-tooltip-side="right"
                    >
                      +{connected.length - 1}
                    </button>
                  )}
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className="sidebar-section agent-heading"
                    onClick={() => onNavigate({ kind: "agents" })}
                  >
                    <span>{t("Agents")}</span>
                    <span className="agent-count">
                      {active > 0
                        ? t("{0} working", [active])
                        : t("All stopped")}
                    </span>
                  </button>
                  <ul className="agent-faces">
                    {faces.map((p) => {
                      return (
                        <li key={p.id}>
                          <button
                            type="button"
                            className={`agent-face ${p.presence}`}
                            aria-label={`${p.displayName} · ${presenceTitle[p.presence]}`}
                            data-tooltip={`${shortName(p.displayName)} · ${presenceTitle[p.presence]}`}
                            style={hopTiming(p.id)}
                            onClick={() =>
                              onNavigate({
                                kind: "agents",
                                // Its panel already open: clicking it again closes it.
                                id:
                                  destination.kind === "agents" &&
                                  destination.id === p.id
                                    ? undefined
                                    : p.id,
                              })
                            }
                          >
                            <AgentBot
                              shape={p.shape}
                              eyes={p.presence === "idle" ? "sleepy" : p.eyes}
                              color={agentColor(p)}
                              size={20}
                            />
                            {p.presence === "idle" && (
                              <span className="face-z" aria-hidden="true">
                                z
                              </span>
                            )}
                          </button>
                        </li>
                      );
                    })}
                    {hidden.length > 0 && (
                      <li>
                        <button
                          type="button"
                          className="agent-face more"
                          onClick={() => onNavigate({ kind: "agents" })}
                          aria-label={t("{0} more agents", [hidden.length])}
                          data-tooltip={t("{0} more agents", [hidden.length])}
                        >
                          +{hidden.length}
                        </button>
                      </li>
                    )}
                  </ul>
                </>
              )}
            </div>
          ) : workingCount > 0 ? (
            <div
              className="agent-status sessions"
              role="status"
              aria-label={agentLine}
            >
              <button
                type="button"
                className="sidebar-section agent-heading"
                onClick={() => onNavigate({ kind: "agents" })}
              >
                <span>{t("Agents")}</span>
                <span className="agent-count">
                  {taskCountLabel(workingCount)}
                </span>
              </button>
              <ul className="agent-faces">
                <li>
                  <button
                    type="button"
                    className="agent-face"
                    aria-label={agentLine}
                    data-tooltip={agentLine}
                    onClick={() => onNavigate({ kind: "agents" })}
                  >
                    <span className="glyph agent" aria-hidden="true" />
                  </button>
                </li>
              </ul>
            </div>
          ) : (
            // An empty slot where the faces go: it opens Agents, which shows how to connect one.
            <button
              type="button"
              className="agent-status none"
              data-tooltip={rail ? t("No agent connected") : undefined}
              data-tooltip-side="right"
              aria-label={t("No agent connected")}
              onClick={() => onNavigate({ kind: "agents" })}
            >
              <AgentBot
                shape="blob"
                eyes="sleepy"
                color="var(--ink-off)"
                size={16}
              />
              {!rail && <span>{t("No agent connected")}</span>}
            </button>
          )}
          {menu && (
            <ContextMenu
              x={menu.x}
              y={menu.y}
              className="sidebar-popover"
              label={t("Actions for {0}", [menu.project.name])}
              items={[
                {
                  label: t("Edit project…"),
                  icon: "pencil",
                  onSelect: () => onEditProject(menu.project),
                },
                {
                  label: t("Move to another workspace…"),
                  icon: "arrowRight",
                  onSelect: () => onMoveProject(menu.project),
                },
                {
                  label: t("Delete project…"),
                  icon: "trash",
                  danger: true,
                  onSelect: () => onDeleteProject(menu.project),
                },
              ]}
              onClose={(restoreFocus) => {
                if (restoreFocus) menu.trigger.focus();
                setMenu(null);
              }}
            />
          )}
          <div className="sidebar-footer">
            <NavItem
              rail={rail}
              icon="keyboard"
              label={t("Keyboard shortcuts")}
              keys={shortcuts.help}
              onClick={onShortcuts}
            />
            <NavItem
              rail={rail}
              icon="gear"
              label={t("Preferences")}
              notice={updateAvailable}
              keys={shortcuts.preferences}
              selected={destination.kind === "preferences"}
              onClick={() =>
                onNavigate({
                  kind: "preferences",
                  ...(updateAvailable && { section: "updates" }),
                })
              }
            />
          </div>
        </>
      )}
    </nav>
  );
}

interface NavItemProps {
  signal?: ReactNode;
  signalLabel?: string;
  railSignal?: "review" | "agent";
  label: string;
  icon?: IconName;
  leading?: ReactNode;
  count?: number;
  /** Lets the board find the row a concluded card flies to. */
  target?: string;
  notice?: boolean;
  selected?: boolean;
  /** A project whose pages are listed under it. */
  expanded?: boolean;
  keys?: string[];
  menuOpen?: boolean;
  rail?: boolean;
  /** Hovering shows something of its own, so the row skips its name tooltip. */
  onHover?: () => void;
  onLeave?: () => void;
  onClick?: () => void;
  onContextMenu?: (event: MouseEvent<HTMLButtonElement>) => void;
}

/** Sidebar row. Its shortcut shows in a tooltip on hover and as a badge while ⌘ is held. */
export function NavItem({
  signal,
  signalLabel,
  railSignal,
  label,
  icon,
  leading,
  count,
  target,
  notice = false,
  selected,
  expanded,
  keys,
  menuOpen,
  rail,
  onHover,
  onLeave,
  onClick,
  onContextMenu,
}: NavItemProps) {
  const hint = keys && shortcutLabel(keys);
  return (
    <button
      type="button"
      className={`nav-item ${selected ? "selected" : ""} ${expanded ? "expanded" : ""} ${menuOpen ? "menu-open" : ""}`}
      aria-current={selected ? "page" : undefined}
      aria-expanded={expanded || undefined}
      data-nav={target}
      aria-label={
        signalLabel
          ? `${label}, ${signalLabel}`
          : count !== undefined
            ? `${label}, ${count}`
            : notice
              ? `${label}, ${t("Update available")}`
              : label
      }
      aria-keyshortcuts={keys && ariaKeys(keys)}
      data-tooltip={
        signalLabel
          ? `${label}, ${signalLabel}${hint ? `  ${hint}` : ""}`
          : onHover
            ? undefined
            : hint
              ? `${label}  ${hint}`
              : rail
                ? label
                : undefined
      }
      data-tooltip-side="right"
      onMouseEnter={onHover}
      onMouseLeave={onLeave}
      onClick={onClick}
      onContextMenu={onContextMenu}
    >
      <span className="nav-leading">
        {leading ?? (icon && <Icon name={icon} size={15} />)}
        {notice && <span className="nav-update-indicator" />}
        {rail && railSignal && (
          <span
            className={`project-rail-dot ${railSignal}`}
            aria-hidden="true"
          />
        )}
      </span>
      <span className="nav-label">{label}</span>
      {signal && (
        <span className="nav-project-signals" aria-hidden="true">
          {signal}
        </span>
      )}
      {count !== undefined && <span className="nav-count">{count}</span>}
      <KeyHint keys={keys} />
    </button>
  );
}

export interface MenuItem {
  id?: string;
  label: string;
  /** Left out, the row keeps the icon's room so labels stay aligned. */
  icon?: IconName;
  /** Drawn in the icon's place, for rows that stand for something with its own mark. */
  leading?: ReactNode;
  /** The current choice among the rows: a check in the icon's slot, or at the end beside a mark. */
  checked?: boolean;
  /** Shows `checked` as a blue row instead of the check, for lists of named things like goals. */
  highlight?: boolean;
  /** A short label after the name, such as a goal's version. */
  tag?: string;
  /** A shortcut or gesture that does the same, shown at the end. */
  hint?: string;
  danger?: boolean;
  /** Grayed, for rows that stand for something finished. */
  muted?: boolean;
  /** Starts a new group: a line is drawn above it. */
  separated?: boolean;
  /** Names the group it starts, above its first row. */
  section?: string;
  /** Kept below the rows, outside their scroll and the search. */
  pinned?: boolean;
  onSelect: () => void;
}

const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase(locale);

/**
 * Menu opened by a right click, at the pointer and kept inside the window. Arrows move, Enter
 * chooses; Escape, Tab, a click outside, scrolling or leaving the window closes it.
 */
export function ContextMenu({
  x,
  y,
  label,
  items,
  onClose,
  anchor,
  heading,
  width,
  align = "start",
  search,
  fadeRows = false,
  className = "",
}: {
  x: number;
  y: number;
  label: string;
  items: MenuItem[];
  onClose: (restoreFocus: boolean) => void;
  /** The button that opened the menu: pressing it again is left to its own click, which closes. */
  anchor?: RefObject<HTMLElement | null>;
  /** A quiet title above the rows. */
  heading?: string;
  width?: number;
  align?: "start" | "end";
  /** A field above the rows that narrows them by name, with what to say when none is left. */
  search?: {
    label: string;
    empty: (query: string) => string;
    create?: (query: string) => MenuItem;
  };
  fadeRows?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const overlayRef = useOverlayExit(ref);
  const field = useRef<HTMLInputElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const needle = fold(query.trim());
  // Narrowed, the rows lose their groups: a heading or line would stand for rows left out.
  const rows = needle
    ? items
        .filter((item) => !item.pinned && fold(item.label).includes(needle))
        .map((item) => ({ ...item, separated: false, section: undefined }))
    : items.filter((item) => !item.pinned);
  const pinned = items.filter((item) => item.pinned);
  if (
    needle &&
    search?.create &&
    !items.some((item) => !item.pinned && fold(item.label) === needle)
  )
    rows.push(search.create(query.trim()));
  const showRows = rows.length > 0 || Boolean(search);
  useLayoutEffect(() => {
    if (fadeRows && showRows) return attachScrollFade(scroll.current);
  }, [fadeRows, showRows]);
  const [position, setPosition] = useState({ left: x, top: y });
  // With a search, the width found on opening stays, so narrowing the rows doesn't shrink it.
  const [opened, setOpened] = useState<number>();
  useLayoutEffect(() => {
    const menu = ref.current;
    if (!menu) return;
    if (search) setOpened(menu.offsetWidth);
    const margin = 8;
    setPosition({
      left: Math.max(
        margin,
        Math.min(
          align === "end" ? x - menu.offsetWidth : x,
          window.innerWidth - menu.offsetWidth - margin,
        ),
      ),
      top: Math.max(
        margin,
        Math.min(y, window.innerHeight - menu.offsetHeight - margin),
      ),
    });
    const checked = menu.querySelector<HTMLElement>("[aria-checked=true]");
    checked?.scrollIntoView({ block: "nearest" });
    (
      field.current ??
      checked ??
      menu.querySelector<HTMLElement>("[role^=menuitem]")
    )?.focus({ preventScroll: true });
  }, [x, y, align]);
  useEffect(() => {
    const outside = (event: Event) => {
      const target = event.target as Node;
      if (ref.current?.contains(target) || anchor?.current?.contains(target))
        return;
      onClose(false);
    };
    const dismiss = () => onClose(false);
    document.addEventListener("pointerdown", outside, true);
    // Scrolling anywhere but the menu moves the row away from it, so the menu goes too.
    document.addEventListener("scroll", outside, true);
    window.addEventListener("blur", dismiss);
    window.addEventListener("resize", dismiss);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("scroll", outside, true);
      window.removeEventListener("blur", dismiss);
      window.removeEventListener("resize", dismiss);
    };
  }, [onClose, anchor]);
  function keyDown(event: KeyboardEvent<HTMLDivElement>) {
    const options = [
      ...event.currentTarget.querySelectorAll<HTMLElement>("[role^=menuitem]"),
    ];
    const index = options.indexOf(document.activeElement as HTMLElement);
    const move = (next: number) => {
      event.preventDefault();
      options[(next + options.length) % options.length]?.focus();
    };
    const typing = event.target === field.current;
    if (typing && event.key === "Enter") {
      event.preventDefault();
      options[0]?.click();
    } else if (
      field.current &&
      !typing &&
      event.key.length === 1 &&
      !event.metaKey &&
      !event.ctrlKey
    )
      // Typing on a row goes on in the field, which takes the letter.
      field.current.focus();
    else if (typing && (event.key === "Home" || event.key === "End")) return;
    else if (event.key === "ArrowDown") move(index + 1);
    else if (event.key === "ArrowUp") move(index - 1);
    else if (event.key === "Home") move(0);
    else if (event.key === "End") move(options.length - 1);
    else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onClose(true);
    } else if (event.key === "Tab") {
      event.preventDefault();
      onClose(true);
    }
  }
  const row = (item: MenuItem, index: number) => {
    // A choice keeps a slot on the left for its check, chosen or not, so the labels line up. A row
    // with its own mark keeps that one slot for the mark, and the check goes to the end.
    const choice = item.checked !== undefined && !item.highlight;
    const checkAtEnd = choice && item.leading !== undefined;
    return [
      item.separated && index > 0 && (
        <div
          key={`${item.label}-line`}
          role="separator"
          className="menu-separator"
        />
      ),
      item.section && (
        <div
          key={`${item.label}-section`}
          className="menu-heading"
          aria-hidden="true"
        >
          {item.section}
        </div>
      ),
      <button
        key={item.id ?? item.label}
        type="button"
        role={item.checked === undefined ? "menuitem" : "menuitemradio"}
        aria-checked={item.checked}
        tabIndex={-1}
        className={`popover-option ${item.danger ? "danger" : ""} ${item.muted ? "muted" : ""} ${item.highlight && item.checked ? "current" : ""}`}
        onClick={() => {
          onClose(false);
          item.onSelect();
        }}
      >
        {choice && !checkAtEnd && (
          <span className="menu-check" aria-hidden="true">
            {item.checked && <Icon name="check" size={14} />}
          </span>
        )}
        {item.leading ??
          (item.icon ? (
            <Icon name={item.icon} size={14} />
          ) : (
            !choice && <span className="menu-icon-space" aria-hidden="true" />
          ))}
        <span className="popover-label">{item.label}</span>
        {item.tag && <span className="version-tag">{item.tag}</span>}
        {item.hint && <kbd className="popover-hint">{item.hint}</kbd>}
        {checkAtEnd && (
          <span className="menu-check end" aria-hidden="true">
            {item.checked && <Icon name="check" size={14} />}
          </span>
        )}
      </button>,
    ];
  };
  return createPortal(
    <div
      ref={overlayRef}
      role="menu"
      aria-label={label}
      className={`popover-list context-menu ${className}`}
      style={{ position: "fixed", ...position, width: width ?? opened }}
      onKeyDown={keyDown}
      onContextMenu={(event) => event.preventDefault()}
    >
      {heading && (
        <div className="menu-heading" aria-hidden="true">
          {heading}
        </div>
      )}
      {search && (
        <div className="menu-search">
          <Icon name="search" size={13} />
          <input
            ref={field}
            aria-label={search.label}
            placeholder={search.label}
            autoComplete="off"
            spellCheck={false}
            maxLength={search.create ? 80 : undefined}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
      )}
      {showRows && (
        <div ref={scroll} className="popover-rows menu-rows">
          {rows.map(row)}
          {rows.length === 0 && search && (
            <p className="menu-empty">{search.empty(query.trim())}</p>
          )}
        </div>
      )}
      {rows.length > 0 && pinned.length > 0 && (
        <div role="separator" className="menu-separator" />
      )}
      {pinned.map(row)}
    </div>,
    document.body,
  );
}

/**
 * A dashed border whose dashes always close evenly: CSS spaces them at a fixed length and leaves a
 * gap where the perimeter runs out. `pathLength` makes the dash count fixed instead, so they
 * stretch a little to fit. Drawn on the half pixel, so the 1px line stays sharp.
 */
function DashedOutline() {
  return (
    <svg className="dashed-outline" aria-hidden="true">
      <rect
        width="100%"
        height="100%"
        rx="6.5"
        pathLength="100"
        strokeDasharray="0.8 0.6286"
      />
    </svg>
  );
}

/**
 * Each working face hops on its own beat, taken from its id so it keeps it across renders: the row
 * never moves in order, and no two faces stay in step.
 */
function hopTiming(id: string): CSSProperties {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  const beat = Math.abs(hash);
  return {
    animationDuration: `${3.2 + (beat % 23) / 10}s`,
    animationDelay: `-${(beat % 41) / 10}s`,
  };
}
