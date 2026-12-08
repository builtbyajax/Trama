import { useEffect, useId, useMemo, useRef, useState } from "react";
import { searchWorkspace, errorMessage } from "../lib/api";
import { folderOf, noteName } from "../lib/markdown";
import { shortcutLabel } from "../lib/shortcuts";
import type { Project, SearchResult, WorkspaceSearch } from "../lib/types";
import { Icon, type IconName } from "./Icon";
import { Modal } from "./Modal";
import { Highlight } from "./notes/textSearch";
import { t, type Key } from "../lib/i18n";

const kinds: Record<SearchResult["kind"], { label: Key; icon: IconName }> = {
  project: { label: "Project", icon: "folder" },
  goal: { label: "Goal", icon: "target" },
  task: { label: "Task", icon: "check" },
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
  const [query, setQuery] = useState("");
  const [response, setResponse] = useState<WorkspaceSearch | string | null>(
    null,
  );
  const [selected, setSelected] = useState(-1);
  const projectNames = useMemo(
    () => new Map(projects.map(({ id, name }) => [id, name])),
    [projects],
  );
  const term = query.trim();
  useEffect(() => {
    if (!query.trim()) return;
    let active = true;
    const timer = window.setTimeout(() => {
      searchWorkspace(query)
        .then((items) => {
          if (active) setResponse(items);
        })
        .catch((e) => {
          if (active) setResponse(errorMessage(e));
        });
    }, 180);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [query]);

  function changeQuery(next: string) {
    if (next === query) return;
    setResponse(null);
    setSelected(-1);
    setQuery(next);
  }

  const data = typeof response === "string" ? null : response;
  const results = term ? (data?.results ?? []) : recent;
  const activeIndex = term ? Math.max(0, selected) : selected;
  const activeResult = results[activeIndex];
  const loading = Boolean(term) && response === null;
  const status = loading
    ? t("Searching…")
    : term && results.length === 0
      ? t("No matches. Try a shorter or different term.")
      : null;
  const count =
    results.length === 1 ? t("1 result") : t("{0} results", [results.length]);

  return (
    <Modal
      title={t("Search workspace")}
      onClose={onClose}
      className="search-modal"
    >
      <div className="search-body">
        <div className="search-field">
          <Icon name="search" size={17} />
          <input
            ref={input}
            data-autofocus
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={results.length > 0}
            aria-controls={listId}
            aria-activedescendant={
              activeResult ? `${listId}-${activeIndex}` : undefined
            }
            aria-label={t("Search workspace")}
            autoComplete="off"
            spellCheck={false}
            placeholder={t("Search projects, goals, tasks, notes…")}
            value={query}
            onChange={(e) => changeQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || !results.length) return;
              if (e.key === "Enter") {
                e.preventDefault();
                onOpen(activeResult ?? results[0], term);
              }
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                const step = e.key === "ArrowDown" ? 1 : -1;
                const next = Math.max(
                  0,
                  Math.min(results.length - 1, activeIndex + step),
                );
                setSelected(next);
                list.current?.children[next]?.scrollIntoView({
                  block: "nearest",
                });
              }
            }}
          />
          {query && (
            <button
              type="button"
              className="icon-button search-clear"
              aria-label={t("Clear search")}
              onClick={() => {
                changeQuery("");
                input.current?.focus();
              }}
            >
              <Icon name="close" size={13} />
            </button>
          )}
        </div>
        {typeof response === "string" ? (
          <p className="search-status form-error" role="alert">
            {response}
          </p>
        ) : status ? (
          <p className="search-status" role="status">
            {status}
          </p>
        ) : null}
        {data?.notesUnavailable && (
          <p className="search-status" role="status">
            {t("Some notes folders could not be searched.")}
          </p>
        )}
        {!term && results.length > 0 && (
          <h3 className="search-recent-label">{t("Recently opened")}</h3>
        )}
        <div
          ref={list}
          id={listId}
          className="search-results scroll"
          role="listbox"
          hidden={!results.length}
          aria-label={t(term ? "Search results" : "Recently opened")}
        >
          {results.map((item, index) => {
            const { icon, label } = kinds[item.kind];
            const isNote = item.kind === "document";
            const project =
              item.kind === "project" ? "" : projectNames.get(item.projectId);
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
                <span className="search-result-icon">
                  <Icon name={icon} size={15} />
                </span>
                <div className="search-text">
                  <strong>
                    <Highlight
                      text={isNote ? noteName(item.id) : item.title}
                      query={term}
                    />
                  </strong>
                  {(context || item.excerpt) && (
                    <span>
                      {context}
                      {context && item.excerpt && " · "}
                      {item.excerpt && (
                        <Highlight text={item.excerpt} query={term} />
                      )}
                    </span>
                  )}
                </div>
                <span className="search-kind">{t(label)}</span>
              </div>
            );
          })}
        </div>
      </div>
      <footer className="search-foot">
        <span className="search-count" role="status">
          {term && results.length > 0 ? count : ""}
        </span>
        {results.length > 0 && (
          <>
            <span aria-hidden="true">
              <kbd>↑</kbd>
              <kbd>↓</kbd> {t("navigate")}
            </span>
            <span aria-hidden="true">
              <kbd>{shortcutLabel(["enter"])}</kbd> {t("open")}
            </span>
          </>
        )}
        <span aria-hidden="true">
          <kbd>{shortcutLabel(["escape"])}</kbd> {t("close")}
        </span>
      </footer>
    </Modal>
  );
}
