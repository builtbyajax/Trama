import { SkeletonRows } from "./Loading";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { searchWorkspace } from "../lib/api";
import { attachScrollFade } from "../hooks/scrollFade";
import { folderOf, noteName } from "../lib/markdown";
import type { Project, SearchResult, WorkspaceSearch } from "../lib/types";
import { Icon, type IconName } from "./Icon";
import { ClearableSearch } from "./ClearableSearch";
import { Modal } from "./Modal";
import { Highlight } from "./notes/textSearch";
import { t, type Key } from "../lib/i18n";

const kinds: Record<SearchResult["kind"], { label: Key; icon: IconName }> = {
  project: { label: "Project", icon: "folder" },
  goal: { label: "Goal", icon: "target" },
  task: { label: "Task", icon: "todo" },
  document: { label: "Note", icon: "navNotes" },
  message: { label: "Message", icon: "chat" },
  annotation: { label: "Private annotation", icon: "pencil" },
};

export function SearchPanel({
  projects,
  recent,
  onClose,
  onOpen,
}: {
  projects: Project[];
  recent: SearchResult[];
  onClose: () => void;
  onOpen: (result: SearchResult, query: string) => void;
}) {
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [response, setResponse] = useState<{
    term: string;
    value: WorkspaceSearch | null;
  } | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [showSkeleton, setShowSkeleton] = useState(false);
  const [selected, setSelected] = useState(-1);
  const [visibleCount, setVisibleCount] = useState(50);
  const projectNames = useMemo(
    () => new Map(projects.map(({ id, name }) => [id, name])),
    [projects],
  );
  const term = query.trim();
  const loading = Boolean(term) && (retrying || response?.term !== term);
  const skeletonVisible = loading && showSkeleton;

  useEffect(() => {
    if (!loading) {
      setShowSkeleton(false);
      return;
    }
    const timer = window.setTimeout(() => setShowSkeleton(true), 240);
    return () => window.clearTimeout(timer);
  }, [loading]);

  useLayoutEffect(() => {
    const frame = viewport.current;
    const results = content.current;
    if (!frame || !results) return;

    const measure = () => {
      frame.style.setProperty(
        "--search-content-height",
        `${results.offsetHeight}px`,
      );
    };
    measure();
    const stopFade = attachScrollFade(results);
    const observer = new ResizeObserver(measure);
    observer.observe(results);
    return () => {
      stopFade?.();
      observer.disconnect();
    };
  }, []);

  useEffect(() => {
    if (!loading) return;
    let active = true;
    const timer = window.setTimeout(() => {
      searchWorkspace(term)
        .catch(() => null)
        .then((value) => {
          if (!active) return;
          setResponse({ term, value });
          setRetrying(false);
        });
    }, 180);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [loading, term]);

  useLayoutEffect(() => {
    if (content.current) content.current.scrollTop = 0;
  }, [response]);

  function changeQuery(next: string) {
    if (next === query) return;
    if (next.trim() !== term) {
      setSelected(-1);
      setVisibleCount(50);
      setRetrying(false);
    }
    if (!next.trim()) setResponse(null);
    setQuery(next);
  }

  const shownTerm = response?.term ?? "";
  const failed = response?.value === null;
  const data = response?.value;
  const allResults = response ? (data?.results ?? []) : recent;
  const results = allResults.slice(0, visibleCount);
  const activeIndex = shownTerm ? Math.max(0, selected) : selected;
  const activeResult = results[activeIndex];
  const partialNotice = data?.notesUnavailable
    ? t("Some notes folders were left out of the search.")
    : null;
  const count =
    allResults.length === 1
      ? t("1 result")
      : t("{0} results", [allResults.length]);

  return (
    <Modal
      title={t("Search workspace")}
      onClose={onClose}
      className="search-modal"
      hideClose
    >
      <div className="search-body">
        <ClearableSearch
          className="search-field"
          iconSize={17}
          clearIcon="eraser"
          type="text"
          inputRef={input}
          data-autofocus
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={!loading && results.length > 0}
          aria-controls={listId}
          aria-activedescendant={
            !loading && activeResult ? `${listId}-${activeIndex}` : undefined
          }
          aria-label={t("Search workspace")}
          autoComplete="off"
          spellCheck={false}
          placeholder={t("Search projects, goals, tasks, notes…")}
          value={query}
          onChange={changeQuery}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || loading || !results.length) return;
            if (e.key === "Enter") {
              e.preventDefault();
              onOpen(activeResult ?? results[0], term);
            }
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              const step = e.key === "ArrowDown" ? 1 : -1;
              const next = Math.max(
                0,
                Math.min(allResults.length - 1, activeIndex + step),
              );
              if (next >= visibleCount) {
                setVisibleCount(visibleCount + 50);
                requestAnimationFrame(() => {
                  list.current?.children[next]?.scrollIntoView({
                    block: "nearest",
                  });
                });
              }
              setSelected(next);
              list.current?.children[next]?.scrollIntoView({
                block: "nearest",
              });
            }
          }}
        />
        <div
          ref={viewport}
          className={`search-viewport${skeletonVisible ? " show-skeleton" : ""}`}
          aria-busy={loading}
        >
          <SkeletonRows
            label={skeletonVisible ? t("Searching…") : undefined}
            count={7}
            detail
            className="search-loading"
          />
          <div ref={content} className="search-content scroll" inert={loading}>
            {!response && results.length === 0 && (
              <div className="search-feedback search-start">
                <span className="search-result-icon">
                  <Icon name="search" size={16} />
                </span>
                <div>
                  <p className="search-feedback-title">
                    {t("No recent items")}
                  </p>
                  <p>{t("Items you open will appear here.")}</p>
                </div>
              </div>
            )}
            {failed && (
              <div className="search-feedback search-error">
                <div role="alert">
                  <p className="search-feedback-title">
                    {t("Couldn't complete the search")}
                  </p>
                  <p>{t("Try again in a moment.")}</p>
                </div>
                <button
                  type="button"
                  className="button"
                  disabled={loading}
                  onClick={() => {
                    input.current?.focus();
                    setRetrying(true);
                  }}
                >
                  <span className="button-label">{t("Retry")}</span>
                </button>
              </div>
            )}
            {data && results.length === 0 && (
              <div className="search-feedback search-no-results" role="status">
                <p className="search-feedback-title">{t("No results")}</p>
                <p>{t("Try a shorter name or search for another word.")}</p>
                {partialNotice && <p>{partialNotice}</p>}
              </div>
            )}
            {data && results.length > 0 && (
              <p className="search-recent-label" role="status">
                {count}
              </p>
            )}
            {!response && results.length > 0 && (
              <h3 className="search-recent-label">{t("Recently opened")}</h3>
            )}
            <div
              ref={list}
              id={listId}
              className="search-results"
              role="listbox"
              hidden={!results.length}
              aria-label={t(response ? "Search results" : "Recently opened")}
            >
              {results.map((item, index) => {
                const { icon, label } = kinds[item.kind];
                const kindLabel = t(label);
                const isNote = item.kind === "document";
                const project =
                  item.kind === "project"
                    ? ""
                    : projectNames.get(item.projectId);
                const context = [project, isNote && folderOf(item.id)]
                  .filter(Boolean)
                  .join(" · ");
                return (
                  <div
                    key={`${item.kind}:${item.projectId}:${item.id}`}
                    id={`${listId}-${index}`}
                    role="option"
                    aria-selected={index === activeIndex}
                    className={`search-result ${index === activeIndex ? "selected" : ""}`}
                    onMouseMove={() => setSelected(index)}
                    onClick={() => onOpen(item, term)}
                  >
                    <span
                      className="search-result-icon"
                      data-tooltip={kindLabel}
                    >
                      <Icon name={icon} size={15} />
                    </span>
                    <div className="search-text">
                      <strong>
                        <Highlight
                          text={isNote ? noteName(item.id) : item.title}
                          query={shownTerm}
                        />
                      </strong>
                      {(context || item.excerpt) && (
                        <span>
                          {context}
                          {context && item.excerpt && " · "}
                          {item.excerpt && (
                            <Highlight text={item.excerpt} query={shownTerm} />
                          )}
                        </span>
                      )}
                    </div>
                    <span className="sr-only">{kindLabel}</span>
                  </div>
                );
              })}
            </div>
            {results.length < allResults.length && (
              <button
                type="button"
                className="button small"
                onClick={() => setVisibleCount(visibleCount + 50)}
              >
                {t("Show more")}
              </button>
            )}
            {results.length > 0 && partialNotice && (
              <p className="search-feedback search-partial" role="status">
                {partialNotice}
              </p>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}
