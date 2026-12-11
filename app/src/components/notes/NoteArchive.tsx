import { LoadingMark, SkeletonLine } from "../Loading";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import { attachScrollFade } from "../../hooks/scrollFade";
import { searchKey } from "../../hooks/usePopover";
import { useStoredState } from "../../hooks/useStoredState";
import { readDocument } from "../../lib/api";
import { t } from "../../lib/i18n";
import {
  folderOf,
  noteName,
  parseInline,
  parseMarkdown,
  type Inline,
} from "../../lib/markdown";
import { Icon } from "../Icon";
import { ClearableSearch } from "../ClearableSearch";
import { Modal } from "../Modal";
import { ResultsEmptyState } from "../ResultsEmptyState";
import { Segmented } from "../Segmented";

function plainText(tokens: Inline[]): string {
  return tokens
    .map((token) => {
      if ("children" in token) return plainText(token.children);
      if ("text" in token) return token.text;
      return token.kind === "image" ? token.alt : token.label;
    })
    .join("");
}

function noteExcerpt(source: string) {
  const { blocks } = parseMarkdown(source);
  const text =
    blocks
      .flatMap((block) => {
        if (block.kind === "paragraph") return [block.text];
        if (block.kind === "list") return block.items.map((item) => item.text);
        return [];
      })
      .join(" ") ||
    blocks.find((block) => block.kind === "heading")?.text ||
    "";
  const excerpt = plainText(parseInline(text)).replace(/\s+/g, " ").trim();
  return excerpt.length > 420 ? excerpt.slice(0, 420).trimEnd() + "…" : excerpt;
}

export function NoteArchive({
  projectId,
  tabs,
  activePath,
  activeText,
  onClose,
  onCloseTab,
  onOpen,
}: {
  projectId: string;
  tabs: string[];
  activePath: string | null;
  activeText: string | null;
  onClose: () => void;
  onCloseTab: (path: string) => Promise<boolean>;
  onOpen: (path: string) => void;
}) {
  const [view, setView] = useStoredState<"folder" | "grid">(
    "trama.notes.archive-view.v1",
    (saved) => (saved === "grid" ? "grid" : "folder"),
    String,
  );
  const [closing, setClosing] = useState(false);
  const [closingRow, setClosingRow] = useState<{
    tab: string;
    index: number;
    height: number;
  } | null>(null);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<string | null>(activePath);
  const [previews, setPreviews] = useState<Map<string, string | null>>(
    () => new Map(),
  );
  const requested = useRef(new Set<string>());
  const tileId = useId();
  const grid = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const wheel = useRef({ delta: 0, last: -Infinity });
  const swipe = useRef({ y: 0, moved: false });
  const key = searchKey(query);
  function changeQuery(value: string) {
    setClosingRow(null);
    setQuery(value);
    setPicked(value.trim() ? null : activePath);
  }
  function clearSearch() {
    changeQuery("");
    searchInput.current?.focus({ preventScroll: true });
  }
  const shown = useMemo(() => {
    const terms = key.split(/\s+/);
    return key
      ? tabs.filter((tab) => {
          const name = searchKey(tab);
          return terms.every((term) => name.includes(term));
        })
      : tabs;
  }, [key, tabs]);
  const exitingRow =
    closingRow && !tabs.includes(closingRow.tab) ? closingRow : null;
  const sidebarTabs = exitingRow
    ? [
        ...shown.slice(0, exitingRow.index),
        exitingRow.tab,
        ...shown.slice(exitingRow.index),
      ]
    : shown;
  const pickedIndex = picked === null ? -1 : shown.indexOf(picked);
  const index = Math.max(
    0,
    pickedIndex < 0 && picked !== null && activePath !== null
      ? shown.indexOf(activePath)
      : pickedIndex,
  );
  const selected = shown[index];
  const activePreview = useMemo(
    () => (activeText === null ? undefined : noteExcerpt(activeText)),
    [activeText],
  );
  const excerpt =
    selected === activePath && activePreview !== undefined
      ? activePreview
      : selected
        ? previews.get(selected)
        : undefined;
  const readPreview = useCallback(
    (tab: string) => {
      if (requested.current.has(tab)) return;
      requested.current.add(tab);
      const save = (text: string | null) => {
        setPreviews((previous) => new Map(previous).set(tab, text));
      };
      void readDocument(projectId, tab).then(
        (file) => save(noteExcerpt(file.text)),
        () => save(null),
      );
    },
    [projectId],
  );

  useLayoutEffect(() => attachScrollFade(list.current), []);
  useLayoutEffect(() => attachScrollFade(grid.current), []);

  useEffect(() => {
    if (view === "folder" && selected && excerpt === undefined)
      readPreview(selected);
  }, [view, selected, excerpt, readPreview]);

  useEffect(() => {
    const pane = grid.current;
    if (view !== "grid" || !pane) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const { isIntersecting, target } of entries) {
          if (!isIntersecting) continue;
          const tab = (target as HTMLElement).dataset.notePath;
          if (tab) readPreview(tab);
          observer.unobserve(target);
        }
      },
      { root: pane, rootMargin: "100px 0px" },
    );
    for (const tile of pane.children) {
      if (
        activePreview === undefined ||
        (tile as HTMLElement).dataset.notePath !== activePath
      )
        observer.observe(tile);
    }
    return () => {
      observer.disconnect();
    };
  }, [view, tabs, readPreview, activePath, activePreview]);

  useEffect(() => {
    const element = stage.current;
    if (!element || !shown.length) return;
    const browse = (event: WheelEvent) => {
      if (event.ctrlKey || !event.deltaY) return;
      event.preventDefault();
      const input = wheel.current;
      const now = performance.now();
      if (now - input.last < 135) return;
      const delta =
        event.deltaY *
        (event.deltaMode === 1
          ? 16
          : event.deltaMode === 2
            ? element.clientHeight
            : 1);
      if (Math.sign(input.delta) !== Math.sign(delta)) input.delta = 0;
      input.delta += delta;
      if (Math.abs(input.delta) < 32) return;
      const next = shown[index + Math.sign(input.delta)];
      input.delta = 0;
      input.last = now;
      if (next) setPicked(next);
    };
    element.addEventListener("wheel", browse, { passive: false });
    return () => element.removeEventListener("wheel", browse);
  }, [index, shown]);

  useEffect(() => {
    if (exitingRow) return;
    const pane = list.current;
    const row = pane?.querySelector('[aria-current="true"]');
    if (!pane || !row) return;
    const viewport = pane.getBoundingClientRect();
    const target = row.getBoundingClientRect();
    if (target.top < viewport.top) pane.scrollTop += target.top - viewport.top;
    else if (target.bottom > viewport.bottom)
      pane.scrollTop += target.bottom - viewport.bottom;
  }, [selected, exitingRow]);

  function step(direction: number) {
    const next = shown[index + direction];
    if (next) setPicked(next);
  }

  function navigate(event: KeyboardEvent<HTMLElement>) {
    const inSearch = event.target instanceof HTMLInputElement;
    if (inSearch && event.key === "Enter" && selected) {
      event.preventDefault();
      onOpen(selected);
      return;
    }
    const down =
      event.key === "ArrowDown" || (!inSearch && event.key === "ArrowRight");
    const up =
      event.key === "ArrowUp" || (!inSearch && event.key === "ArrowLeft");
    if (!down && !up) return;
    event.preventDefault();
    event.stopPropagation();
    step(down ? 1 : -1);
    const pane = (event.target as HTMLElement).closest(
      ".note-archive-index, .note-archive-stage",
    );
    if (pane)
      requestAnimationFrame(() =>
        pane
          .querySelector<HTMLElement>('[aria-current="true"]')
          ?.focus({ preventScroll: true }),
      );
  }

  async function closeTab(event: MouseEvent<HTMLButtonElement>, tab: string) {
    if (closing || closingRow) return;
    const entry = event.currentTarget.closest(
      ".note-archive-index-row, .note-archive-tile",
    );
    if (
      view === "folder" &&
      entry &&
      !matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      setClosingRow({
        tab,
        index: shown.indexOf(tab),
        height: entry.getBoundingClientRect().height,
      });
    }
    const next = entry?.nextElementSibling ?? entry?.previousElementSibling;
    const focusTarget =
      next?.querySelector<HTMLElement>("[data-note-action]") ??
      entry
        ?.closest("dialog")
        ?.querySelector<HTMLElement>('[aria-checked="true"]');
    focusTarget?.focus({ preventScroll: true });
    setClosing(true);
    try {
      if (!(await onCloseTab(tab))) setClosingRow(null);
    } finally {
      setClosing(false);
    }
  }

  function closeButton(tab: string) {
    const label = t("Close {0}", [noteName(tab)]);
    return (
      <button
        type="button"
        className="icon-button small note-archive-close-tab"
        aria-label={label}
        disabled={closing || closingRow !== null}
        onClick={(event) => void closeTab(event, tab)}
      >
        <Icon name="close" size={13} />
      </button>
    );
  }

  return (
    <Modal
      title={t("Open tabs")}
      className="note-archive"
      onClose={onClose}
      headerActions={
        <Segmented
          label={t("Tab view")}
          value={view}
          onChange={(mode) => {
            setClosingRow(null);
            setView(mode);
          }}
          options={[
            {
              value: "folder",
              label: (
                <>
                  <Icon name="folder" size={14} />
                  <span className="note-archive-view-label button-label">
                    {t("Folder")}
                  </span>
                </>
              ),
              props: { "aria-label": t("Folder") },
            },
            {
              value: "grid",
              label: (
                <>
                  <Icon name="layoutGrid" size={14} />
                  <span className="note-archive-view-label button-label">
                    {t("Grid")}
                  </span>
                </>
              ),
              props: { "aria-label": t("Grid") },
            },
          ]}
        />
      }
    >
      <div className="note-archive-panes">
        <div
          className="note-archive-layout modal-body"
          inert={view !== "folder"}
          onKeyDown={navigate}
        >
          <aside className="note-archive-sidebar" aria-label={t("Open notes")}>
            <ClearableSearch
              className="notes-search"
              inputRef={searchInput}
              data-autofocus={view === "folder" ? "" : undefined}
              aria-label={t("Find open notes…")}
              placeholder={t("Find open notes…")}
              value={query}
              onChange={changeQuery}
            />
            <div className="note-archive-index scroll" ref={list}>
              {sidebarTabs.map((tab) => {
                const exit = exitingRow?.tab === tab ? exitingRow : null;
                return (
                  <div
                    key={tab}
                    className="note-archive-index-row"
                    data-current={tab === selected ? "" : undefined}
                    data-exiting={exit ? "" : undefined}
                    inert={exit !== null}
                    style={
                      exit
                        ? ({
                            "--closing-row-height": `${exit.height}px`,
                          } as CSSProperties)
                        : undefined
                    }
                    onAnimationEnd={
                      exit
                        ? (event) => {
                            if (event.target === event.currentTarget)
                              setClosingRow(null);
                          }
                        : undefined
                    }
                  >
                    <button
                      type="button"
                      className="note-archive-index-action"
                      data-note-action
                      aria-current={tab === selected ? "true" : undefined}
                      onClick={() => setPicked(tab)}
                      onDoubleClick={() => onOpen(tab)}
                    >
                      <span className="note-archive-index-icon">
                        <Icon name="file" size={14} />
                        {exit && (
                          <svg
                            className="icon note-archive-exit-trash"
                            width="14"
                            height="14"
                            viewBox="0 0 16 16"
                            aria-hidden="true"
                          >
                            <path d="M4.5 4.5l.6 9h5.8l.6-9M7 7v4m2-4v4" />
                            <path
                              className="note-archive-trash-lid"
                              d="M3 4.5h10M6.5 4.5V3h3v1.5"
                            />
                          </svg>
                        )}
                      </span>
                      <span className="note-archive-index-label">
                        <span className="truncate">{noteName(tab)}</span>
                        {folderOf(tab) && (
                          <small className="truncate">{folderOf(tab)}</small>
                        )}
                      </span>
                    </button>
                    <span className="note-archive-index-close">
                      {closeButton(tab)}
                    </span>
                  </div>
                );
              })}
            </div>
          </aside>
          <section
            className="note-archive-browser"
            aria-label={t("Open notes")}
          >
            <div
              className="note-archive-stage"
              ref={stage}
              onPointerDown={(event) => {
                swipe.current = { y: event.clientY, moved: false };
              }}
              onPointerUp={(event) => {
                if (event.pointerType === "mouse") return;
                const distance = swipe.current.y - event.clientY;
                if (Math.abs(distance) < 35) return;
                swipe.current.moved = true;
                step(Math.sign(distance));
              }}
              onClickCapture={(event) => {
                if (event.detail && swipe.current.moved)
                  event.stopPropagation();
              }}
            >
              {!selected && (
                <ResultsEmptyState
                  title={t(tabs.length ? "No matching tabs" : "No open tabs.")}
                  icon={tabs.length ? "search" : "files"}
                  onClear={key ? clearSearch : undefined}
                />
              )}
              {shown.slice(Math.max(0, index - 3), index + 4).map((tab, i) => {
                const offset = Math.max(0, index - 3) + i - index;
                const distance = Math.abs(offset);
                const current = offset === 0;
                return (
                  <button
                    key={tab}
                    type="button"
                    tabIndex={current ? 0 : -1}
                    className="note-archive-leaf"
                    data-side={offset > 0 ? "below" : undefined}
                    aria-current={current ? "true" : undefined}
                    aria-label={
                      current
                        ? t("Open {0}", [noteName(tab)])
                        : t("Preview {0}", [noteName(tab)])
                    }
                    style={
                      {
                        "--leaf-distance": distance,
                        "--leaf-direction": Math.sign(offset),
                      } as CSSProperties
                    }
                    onClick={() => (current ? onOpen(tab) : setPicked(tab))}
                  >
                    <span className="note-archive-leaf-edge">
                      <span className="truncate">{noteName(tab)}</span>
                      <small className="truncate">{folderOf(tab)}</small>
                    </span>
                    <span className="note-archive-leaf-content">
                      {folderOf(tab) && (
                        <small className="truncate">{folderOf(tab)}</small>
                      )}
                      <strong>{noteName(tab)}</strong>
                      {current && (
                        <span className="note-archive-excerpt">
                          {excerpt === undefined ? (
                            <>
                              <LoadingMark label={t("Loading…")} />
                              <SkeletonLine width="88%" />
                              <SkeletonLine width="64%" />
                            </>
                          ) : excerpt === null ? (
                            t("Preview unavailable")
                          ) : (
                            excerpt || t("Empty note.")
                          )}
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
            <footer className="note-archive-footer">
              <button
                type="button"
                className="icon-button"
                aria-label={t("Previous tab")}
                disabled={index === 0}
                onClick={() => step(-1)}
              >
                <Icon name="chevronUp" size={15} />
              </button>
              <span className="note-archive-position" aria-live="polite">
                {selected ? `${index + 1} / ${shown.length}` : "0 / 0"}
              </span>
              <button
                type="button"
                className="icon-button"
                aria-label={t("Next tab")}
                disabled={index + 1 >= shown.length}
                onClick={() => step(1)}
              >
                <Icon name="chevronDown" size={15} />
              </button>
              <button
                type="button"
                className="button primary"
                disabled={!selected}
                onClick={() => selected && onOpen(selected)}
              >
                <span className="button-label">{t("Open tab")}</span>
              </button>
            </footer>
          </section>
        </div>
        <div className="note-archive-grid" ref={grid} inert={view !== "grid"}>
          {tabs.map((tab, index) => {
            const name = noteName(tab);
            const folder = folderOf(tab) || t("Vault root");
            const preview =
              (tab === activePath ? activePreview : undefined) ??
              previews.get(tab);
            const previewId = `${tileId}-${index}`;
            return (
              <article
                key={tab}
                className="note-archive-tile"
                data-note-path={tab}
                data-current={tab === activePath ? "" : undefined}
              >
                <button
                  type="button"
                  className="note-archive-tile-action"
                  data-note-action
                  aria-current={tab === activePath ? "true" : undefined}
                  aria-label={name}
                  aria-describedby={
                    preview !== undefined ? previewId : undefined
                  }
                  onClick={() => onOpen(tab)}
                >
                  <Icon name="file" size={15} />
                  <span className="note-archive-tile-title">
                    <strong>{name}</strong>
                    <small className="truncate" data-tooltip={tab}>
                      {folder}
                    </small>
                  </span>
                </button>
                {closeButton(tab)}
                {preview !== undefined && (
                  <p className="note-archive-excerpt" id={previewId}>
                    {preview === null
                      ? t("Preview unavailable")
                      : preview || t("Empty note.")}
                  </p>
                )}
              </article>
            );
          })}
          {!tabs.length && (
            <ResultsEmptyState title={t("No open tabs.")} icon="files" />
          )}
        </div>
      </div>
    </Modal>
  );
}
