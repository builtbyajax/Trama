import {
  useLayoutEffect,
  useRef,
  useState,
  type DragEvent,
  type MouseEvent,
} from "react";
import { errorMessage, revealLabel, revealPath } from "../../lib/api";
import { ariaKeys, shortcutLabel } from "../../lib/shortcuts";
import { folderOf, noteName } from "../../lib/markdown";
import { attachScrollFade } from "../../hooks/scrollFade";
import type { DocumentFile } from "../../lib/types";
import { Icon } from "../Icon";
import { saveText, type SaveState } from "./useNoteFile";
import { t } from "../../lib/i18n";

/** The open notes as tabs, with the save state and the reading actions at the right. */
export function NoteTabs({
  tabs,
  path,
  file,
  editing,
  save,
  root,
  onShowTree,
  onOpen,
  onClose,
  onMenu,
  onMove,
  archiveOpen,
  onShowArchive,
  onEdit,
  notify,
}: {
  tabs: string[];
  path: string | null;
  file: DocumentFile | null;
  editing: boolean;
  save: SaveState;
  root: string;
  onShowTree: () => void;
  onOpen: (note: string) => void;
  onClose: (note: string) => void;
  onMenu: (event: MouseEvent<HTMLElement>, note: string) => void;
  onMove: (note: string, target: string, after: boolean) => void;
  archiveOpen: boolean;
  onShowArchive: (trigger: HTMLButtonElement) => void;
  onEdit: () => void;
  notify: (text: string, error?: boolean) => void;
}) {
  const list = useRef<HTMLDivElement>(null);
  const dragging = useRef<string | null>(null);
  const [drop, setDrop] = useState<{ tab: string; after: boolean } | null>(
    null,
  );
  const names = tabs.map(noteName);
  const focusableTab = Math.max(0, path ? tabs.indexOf(path) : 0);

  useLayoutEffect(() => attachScrollFade(list.current, "horizontal"), []);

  useLayoutEffect(() => {
    const strip = list.current;
    const active = strip
      ?.querySelector('[aria-selected="true"]')
      ?.closest(".note-tab");
    if (!strip || !active) return;
    const reveal = () => {
      const viewport = strip.getBoundingClientRect();
      const tab = active.getBoundingClientRect();
      const inset = Math.max(0, Math.min(32, (viewport.width - tab.width) / 2));
      if (tab.left < viewport.left + inset)
        strip.scrollLeft += tab.left - viewport.left - inset;
      else if (tab.right > viewport.right - inset)
        strip.scrollLeft += tab.right - viewport.right + inset;
    };
    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(strip);
    return () => observer.disconnect();
  }, [path]);

  function clearDrag() {
    dragging.current = null;
    setDrop(null);
  }

  function isAfter(event: DragEvent<HTMLElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    return event.clientX >= rect.left + rect.width / 2;
  }

  return (
    <header className="note-tabs">
      <button
        type="button"
        className="icon-button tree-toggle"
        aria-label={t("Show notes")}
        onClick={() => onShowTree()}
      >
        <Icon name="sidebar" size={15} />
      </button>
      <div
        ref={list}
        className="note-tablist"
        role="tablist"
        aria-label={t("Open notes")}
        onDragOver={(event) => {
          if (!dragging.current) return;
          const strip = event.currentTarget;
          const rect = strip.getBoundingClientRect();
          if (event.clientX < rect.left + 24) strip.scrollLeft -= 20;
          if (event.clientX > rect.right - 24) strip.scrollLeft += 20;
        }}
        onDragLeave={(event) => {
          if (
            !(event.relatedTarget instanceof Node) ||
            !event.currentTarget.contains(event.relatedTarget)
          )
            setDrop(null);
        }}
      >
        {tabs.map((tab, index) => {
          const on = tab === path;
          const name = names[index];
          const folder =
            names.indexOf(name) !== names.lastIndexOf(name)
              ? folderOf(tab) || t("Vault root")
              : null;
          return (
            <div
              key={tab}
              className={`note-tab ${on ? "on" : ""}`}
              data-drop={
                drop?.tab === tab
                  ? drop.after
                    ? "after"
                    : "before"
                  : undefined
              }
              data-tooltip={tab}
              draggable={tabs.length > 1}
              onDragStart={(event) => {
                if ((event.target as HTMLElement).closest(".note-tab-close")) {
                  event.preventDefault();
                  return;
                }
                dragging.current = tab;
                event.dataTransfer.effectAllowed = "move";
                event.dataTransfer.setData("application/x-trama-note-tab", "");
              }}
              onDragEnd={clearDrag}
              onDragOver={(event) => {
                if (!dragging.current) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
                const after = isAfter(event);
                setDrop((current) =>
                  dragging.current === tab
                    ? null
                    : current?.tab === tab && current.after === after
                      ? current
                      : { tab, after },
                );
              }}
              onDrop={(event) => {
                if (!dragging.current) return;
                event.preventDefault();
                onMove(dragging.current, tab, isAfter(event));
                clearDrag();
              }}
              onContextMenu={(event) => onMenu(event, tab)}
              onAuxClick={(event) => {
                if (event.button === 1) onClose(tab);
              }}
            >
              <button
                type="button"
                role="tab"
                aria-selected={on}
                aria-label={folder ? `${name} · ${folder}` : undefined}
                aria-keyshortcuts="ArrowLeft ArrowRight Shift+ArrowLeft Shift+ArrowRight"
                tabIndex={index === focusableTab ? 0 : -1}
                className="note-tab-name"
                onClick={() => onOpen(tab)}
                onKeyDown={(event) => {
                  if (
                    event.altKey ||
                    event.ctrlKey ||
                    event.metaKey ||
                    (event.key !== "ArrowLeft" && event.key !== "ArrowRight")
                  )
                    return;
                  event.preventDefault();
                  const after = event.key === "ArrowRight";
                  const next = index + (after ? 1 : -1);
                  if (event.shiftKey) {
                    const target = tabs[next];
                    if (!target) return;
                    const button = event.currentTarget;
                    onMove(tab, target, after);
                    requestAnimationFrame(() => button.focus());
                    return;
                  }
                  const target = (next + tabs.length) % tabs.length;
                  if (target === index) return;
                  list.current
                    ?.querySelectorAll<HTMLButtonElement>('[role="tab"]')
                    [target]?.focus();
                  onOpen(tabs[target]);
                }}
              >
                <Icon name={on && editing ? "pencil" : "file"} size={13} />
                <span className="note-tab-label">
                  <span
                    className={folder ? "truncate" : "truncate button-label"}
                  >
                    {name}
                  </span>
                  {folder && <small className="truncate">{folder}</small>}
                </span>
              </button>
              <button
                type="button"
                className="note-tab-close"
                aria-label={t("Close {0}", [
                  folder ? `${name} · ${folder}` : name,
                ])}
                onClick={() => onClose(tab)}
              >
                <Icon name="close" size={12} />
              </button>
            </div>
          );
        })}
      </div>
      <div className="note-tabs-tail">
        {file && (editing || save !== "saved") && (
          <span className={`save-state note-save ${save}`} role="status">
            {save === "pending" || save === "saving" ? (
              <>
                <Icon name="spinner" size={14} />
                <span className="sr-only">{saveText[save]}</span>
              </>
            ) : (
              <>
                <span className="save-dot" aria-hidden="true" />
                {saveText[save]}
              </>
            )}
          </span>
        )}
        {tabs.length > 0 && (
          <button
            type="button"
            className="icon-button"
            aria-label={t("Open tabs")}
            data-tooltip={t("Open tabs")}
            aria-haspopup="dialog"
            aria-expanded={archiveOpen}
            onClick={(event) => onShowArchive(event.currentTarget)}
          >
            <Icon name="files" size={15} />
          </button>
        )}
        {file && !editing && (
          <>
            <button
              type="button"
              className="icon-button"
              aria-label={revealLabel()}
              data-tooltip={revealLabel()}
              onClick={() =>
                void revealPath(`${root}/${file.path}`).catch((e) =>
                  notify(errorMessage(e), true),
                )
              }
            >
              <Icon name="folder" size={15} />
            </button>
            <button
              type="button"
              className="button small ghost"
              aria-keyshortcuts={ariaKeys(["mod", "e"])}
              onClick={() => onEdit()}
            >
              <Icon name="pencil" size={13} />
              <span className="button-label">{t("Edit")}</span>
              <kbd className="button-kbd">{shortcutLabel(["mod", "e"])}</kbd>
            </button>
          </>
        )}
      </div>
    </header>
  );
}
