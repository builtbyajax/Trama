import { SkeletonLine } from "../Loading";
import {
  Fragment,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { searchKey } from "../../hooks/usePopover";
import {
  copyText,
  errorMessage,
  listDocuments,
  searchDocuments,
} from "../../lib/api";
import { folderOf, noteName } from "../../lib/markdown";
import type {
  DocumentHit,
  DocumentListing,
  Project,
  TaskDocument,
  Task,
} from "../../lib/types";
import { ago } from "../../lib/types";
import { CopyIcon, Icon, StatusIcon } from "../Icon";
import { ClearableSearch } from "../ClearableSearch";
import { ProjectMark } from "../ProjectMark";
import { ResultsEmptyState } from "../ResultsEmptyState";
import { Modal } from "../Modal";
import { ArchiveProjectFilter } from "../ArchiveProjectFilter";
import { Select } from "../Select";
import { Highlight } from "./textSearch";
import { NotesFolderForm } from "./NotesSetup";
import { locale, t } from "../../lib/i18n";

type Listing = DocumentListing | { error: string };
type VaultRead = { folder: string; revision: number; listing: Listing };
type Sort = "edited" | "name";
export type VaultView = "notes" | "folders";
const pageSize = 50;
const noteCount = new Intl.NumberFormat(locale);
type Row = { project: Project; path: string; modified: number };

function VaultFolderPath({
  folder,
  projectName,
  notify,
}: {
  folder: string;
  projectName: string;
  notify: (message: string, error?: boolean) => void;
}) {
  const path = folder
    .replace(/^\\\\\?\\UNC\\/i, "\\\\")
    .replace(/^\\\\\?\\(?=[a-z]:\\)/i, "");
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const label = t("Copy path of {0}", [projectName]);

  async function copy() {
    try {
      await copyText(path);
      notify(t("Path copied."));
      setCopied(true);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(false), 1400);
    } catch {
      notify(t("Couldn't copy."), true);
    }
  }

  return (
    <div className="vault-folder-path">
      <span className="row-sub truncate">{path}</span>
      <button
        type="button"
        className="icon-button small"
        aria-label={label}
        data-tooltip={label}
        onClick={() => void copy()}
      >
        <CopyIcon copied={copied} size={13} />
      </button>
    </div>
  );
}

/**
 * Every project's notes in one table: the tasks each one is attached to, its project, folder and
 * when it changed. A note opens in its project's Notes. The search goes through the names and
 * text of all vaults at once.
 */
export function Vaults({
  projects,
  tasks,
  documents,
  revision,
  view,
  onView,
  onOpen,
  onChanged,
  notify,
}: {
  projects: Project[];
  tasks: Task[];
  documents: TaskDocument[];
  revision: number;
  view: VaultView;
  onView: (view: VaultView) => void;
  onChanged: () => void;
  notify: (message: string, error?: boolean) => void;
  /** Opens a project's notes, on a note and the text searched when given. */
  onOpen: (
    projectId: string,
    path?: string,
    find?: string,
    edit?: boolean,
  ) => void;
}) {
  const vaults = useMemo(
    () => projects.filter((project) => project.documentsFolder),
    [projects],
  );
  const [editingFolder, setEditingFolder] = useState<string | null>(null);
  const folderProject = projects.find((p) => p.id === editingFolder);
  const [reads, setReads] = useState<Record<string, VaultRead>>({});
  const [query, setQuery] = useState("");
  const searchInput = useRef<HTMLInputElement>(null);
  const retryTimers = useRef(new Map<string, number>());
  const [retryingFolders, setRetryingFolders] = useState<string[]>([]);
  const [hits, setHits] = useState<{
    query: string;
    key: string;
    revision: number;
    byProject: Record<string, DocumentHit[]>;
  } | null>(null);
  const [only, setOnly] = useState("");
  const [sort, setSort] = useState<Sort>("edited");
  const [page, setPage] = useState(0);
  const key = vaults.map((p) => `${p.id}:${p.documentsFolder}`).join("|");
  const text = query.trim();
  const displayedHits = hits?.key === key ? hits : null;
  const displayedQuery = text.length < 2 ? text : (displayedHits?.query ?? "");
  useLayoutEffect(() => setPage(0), [displayedQuery]);

  useEffect(() => {
    const timers = retryTimers.current;
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      timers.clear();
    };
  }, []);

  function retryFolder(id: string) {
    if (retryTimers.current.has(id)) return;
    setRetryingFolders((ids) => [...ids, id]);
    retryTimers.current.set(
      id,
      window.setTimeout(() => {
        retryTimers.current.delete(id);
        setRetryingFolders((ids) => ids.filter((entry) => entry !== id));
      }, 450),
    );
    onChanged();
  }

  useEffect(() => {
    let active = true;
    for (const project of projects) {
      const folder = project.documentsFolder;
      if (!folder) continue;
      const save = (listing: Listing) => {
        if (active)
          setReads((all) => ({
            ...all,
            [project.id]: { folder, revision, listing },
          }));
      };
      void listDocuments(project.id).then(save, (e) =>
        save({ error: errorMessage(e) }),
      );
    }
    return () => {
      active = false;
    };
    // The folders, not the project objects, decide what to read.
  }, [key, revision]);

  useEffect(() => {
    if (text.length < 2) return;
    let active = true;
    const timer = window.setTimeout(() => {
      void Promise.all(
        projects
          .filter((p) => p.documentsFolder)
          .map((p) =>
            searchDocuments(p.id, text).then(
              (found) => [p.id, found] as const,
              () => [p.id, [] as DocumentHit[]] as const,
            ),
          ),
      ).then((all) => {
        if (active)
          setHits({
            query: text,
            key,
            revision,
            byProject: Object.fromEntries(all),
          });
      });
    }, 180);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [key, text, revision]);

  // A project picked before stops filtering once its vault is gone.
  const selectedVault = vaults.some((p) => p.id === only) ? only : "";
  const shownVaults = vaults.filter(
    (p) => !selectedVault || p.id === selectedVault,
  );
  const listings = Object.fromEntries(
    vaults.map((p) => {
      const read = reads[p.id];
      return [
        p.id,
        read?.folder === p.documentsFolder ? read.listing : undefined,
      ];
    }),
  );
  const reading = vaults.some(
    (p) => !listings[p.id] || reads[p.id].revision !== revision,
  );
  const initialReading = shownVaults.some((p) => !listings[p.id]);
  const hasReadableVault = shownVaults.some((p) => {
    const listing = listings[p.id];
    return listing && !("error" in listing);
  });

  const needle = searchKey(displayedQuery);
  const searching =
    text.length >= 2 &&
    (displayedHits?.query !== text || displayedHits.revision !== revision);
  const rows: (Row & { excerpt?: string })[] = shownVaults.flatMap(
    (project) => {
      const listing = listings[project.id];
      if (!listing || "error" in listing) return [];
      const found = needle
        ? new Map(
            (displayedHits?.byProject[project.id] ?? []).map(
              (h) => [h.path, h.excerpt] as const,
            ),
          )
        : null;
      return listing.recent
        .filter(
          (r) =>
            !found ||
            searchKey(noteName(r.path)).includes(needle) ||
            found.has(r.path),
        )
        .map((r) => ({
          project,
          path: r.path,
          modified: r.modified,
          excerpt: searchKey(noteName(r.path)).includes(needle)
            ? undefined
            : found?.get(r.path),
        }));
    },
  );
  rows.sort((a, b) =>
    sort === "edited"
      ? b.modified - a.modified
      : noteName(a.path).localeCompare(noteName(b.path)),
  );
  const lastPage = Math.max(0, Math.ceil(rows.length / pageSize) - 1);
  const currentPage = Math.min(page, lastPage);
  const firstRow = currentPage * pageSize;
  const notesOnPage = Math.min(pageSize, rows.length - firstRow);
  const visibleRows = rows.slice(firstRow, firstRow + pageSize);
  const visiblePages =
    lastPage < 5
      ? Array.from({ length: lastPage + 1 }, (_, index) => index)
      : [
          ...new Set([
            0,
            currentPage - 1,
            currentPage,
            currentPage + 1,
            lastPage,
          ]),
        ]
          .filter((index) => index >= 0 && index <= lastPage)
          .sort((a, b) => a - b);
  const tasksOf = (projectId: string, path: string) =>
    tasks.filter(
      (task) =>
        task.projectId === projectId &&
        documents.some((d) => d.taskId === task.id && d.path === path),
    );
  const showTable = rows.length > 0 || initialReading;
  const noSearchResults = !showTable && Boolean(needle) && hasReadableVault;
  function updateQuery(value: string) {
    const trimmed = value.trim();
    if (trimmed.length < 2) {
      setHits({ query: trimmed, key, revision, byProject: {} });
    }
    setQuery(value);
  }

  return (
    <div className="page scroll vaults-page">
      <div className="page-inner wide">
        {view === "notes" &&
          (vaults.length === 0 ? (
            <div className="empty-state">
              <Icon name="vault" size={22} />
              <strong>{t("No project has a vault")}</strong>
              <p>
                {t("Choose a project folder to see its Markdown notes here.")}
              </p>
              {projects.length > 0 && (
                <button
                  type="button"
                  className="button small"
                  onClick={() => onView("folders")}
                >
                  <span className="button-label">{t("Manage folders")}</span>
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="page-filter-bar vaults-tools">
                <ClearableSearch
                  inputRef={searchInput}
                  className="vaults-search"
                  iconSize={13}
                  aria-label={t("Search all vaults")}
                  placeholder={t("Search all vaults")}
                  value={query}
                  spellCheck={false}
                  autoComplete="off"
                  onChange={updateQuery}
                  onKeyDown={(event) => {
                    if (event.key === "Escape" && query) {
                      event.stopPropagation();
                      updateQuery("");
                    }
                  }}
                />
                {(reading || searching) && (
                  <span
                    className="sr-only"
                    role="status"
                    aria-label={
                      reading ? t("Reading the folder…") : t("Searching…")
                    }
                  />
                )}
                <div className="page-filter-actions">
                  {vaults.length > 1 && (
                    <ArchiveProjectFilter
                      projects={vaults}
                      value={selectedVault || null}
                      onChange={(value) => {
                        setOnly(value ?? "");
                        setPage(0);
                      }}
                    />
                  )}
                  <Select
                    className={`filter-select${sort !== "edited" ? " on" : ""}`}
                    size="sm"
                    align="end"
                    label={t("Order")}
                    value={sort}
                    onChange={(value) => {
                      setSort(value);
                      setPage(0);
                    }}
                    options={[
                      { value: "edited", label: t("Recently edited") },
                      { value: "name", label: t("Name") },
                    ]}
                  />
                </div>
              </div>

              {!showTable &&
                (noSearchResults ? (
                  <ResultsEmptyState
                    title={t("No notes found")}
                    onClear={() => {
                      searchInput.current?.focus({ preventScroll: true });
                      updateQuery("");
                    }}
                  />
                ) : (
                  <ResultsEmptyState
                    icon={hasReadableVault ? "file" : "warning"}
                    title={
                      hasReadableVault
                        ? t("No .md notes in this folder.")
                        : t("No vault could be opened.")
                    }
                  />
                ))}

              <div
                className="vault-table"
                role="table"
                aria-label={t("Notes")}
                hidden={!showTable}
              >
                <div className="vault-tr head" role="row">
                  <span role="columnheader">{t("Note")}</span>
                  <span role="columnheader">{t("Tasks")}</span>
                  <span role="columnheader">{t("Project")}</span>
                  <span role="columnheader">{t("Folder")}</span>
                  <span role="columnheader" className="end">
                    {t("Edited")}
                  </span>
                </div>
                {visibleRows.map((row) => {
                  const attached = tasksOf(row.project.id, row.path);
                  const first = attached[0];
                  const folder = folderOf(row.path);
                  return (
                    <button
                      key={`${row.project.id}:${row.path}`}
                      type="button"
                      role="row"
                      className="vault-tr"
                      onClick={() =>
                        onOpen(
                          row.project.id,
                          row.path,
                          row.excerpt ? displayedQuery : undefined,
                        )
                      }
                    >
                      <span role="cell" className="vault-note-name">
                        <Icon name="file" size={14} />
                        <span className="vault-note-lines">
                          <span className="vault-note-title">
                            <span className="truncate">
                              <Highlight
                                text={noteName(row.path)}
                                query={displayedQuery}
                              />
                            </span>
                            {row.excerpt && (
                              <span className="vault-excerpt truncate">
                                <Highlight
                                  text={row.excerpt}
                                  query={displayedQuery}
                                />
                              </span>
                            )}
                          </span>
                          <span
                            className="vault-note-location"
                            title={
                              folder
                                ? `${row.project.name} / ${folder}`
                                : row.project.name
                            }
                          >
                            <span className="truncate">{row.project.name}</span>
                            {folder && (
                              <span className="vault-note-folder truncate">{` / ${folder}`}</span>
                            )}
                          </span>
                        </span>
                      </span>
                      <span role="cell" className="vault-tasks">
                        {first ? (
                          <>
                            <span className="vault-task">
                              <StatusIcon status={first.status} size={13} />
                              <span className="truncate">{first.title}</span>
                            </span>
                            {attached.length > 1 && (
                              <span
                                className="vault-more"
                                data-tooltip={attached
                                  .slice(1)
                                  .map((task) => task.title)
                                  .join("\n")}
                              >
                                +{attached.length - 1}
                              </span>
                            )}
                          </>
                        ) : (
                          <span className="vault-none">–</span>
                        )}
                      </span>
                      <span role="cell" className="vault-project">
                        <ProjectMark project={row.project} />
                        <span className="truncate">{row.project.name}</span>
                      </span>
                      <span role="cell" className="vault-folder truncate">
                        {folder || "–"}
                      </span>
                      <span role="cell" className="vault-edited end">
                        {ago(row.modified)}
                      </span>
                    </button>
                  );
                })}
                {initialReading && rows.length === 0 && (
                  <div className="search-skeleton" aria-hidden="true">
                    {Array.from({ length: 6 }, (_, index) => (
                      <div
                        className="vault-tr vault-loading-row"
                        key={index}
                        aria-hidden="true"
                      >
                        <span className="vault-note-name">
                          <span className="skeleton-icon" />
                          <SkeletonLine width={index % 2 ? "60%" : "82%"} />
                        </span>
                        <SkeletonLine width="65%" />
                        <SkeletonLine width="75%" />
                        <SkeletonLine width="58%" />
                        <SkeletonLine width="70%" />
                      </div>
                    ))}
                  </div>
                )}
              </div>
              {rows.length > 0 && (
                <footer className="vault-pages">
                  <span className="vault-page-range" role="status">
                    <Icon name="fileText" size={14} />
                    <span>
                      {notesOnPage === 1
                        ? t("1 note on this page")
                        : t("{0} notes on this page", [
                            noteCount.format(notesOnPage),
                          ])}
                      {lastPage > 0 && (
                        <span className="vault-page-total">
                          <span aria-hidden="true"> · </span>
                          {t("{0} in total|notes", [
                            noteCount.format(rows.length),
                          ])}
                        </span>
                      )}
                    </span>
                  </span>
                  {lastPage > 0 && (
                    <nav
                      className="vault-page-controls"
                      aria-label={t("Notes pagination")}
                    >
                      <button
                        type="button"
                        className="icon-button"
                        aria-label={t("Previous page")}
                        disabled={currentPage === 0}
                        onClick={() => setPage(currentPage - 1)}
                      >
                        <Icon name="chevronLeft" size={15} />
                      </button>
                      {visiblePages.map((number, position) => (
                        <Fragment key={number}>
                          {position > 0 &&
                            number - visiblePages[position - 1] > 1 && (
                              <span
                                className="vault-page-gap"
                                aria-hidden="true"
                              >
                                …
                              </span>
                            )}
                          <button
                            type="button"
                            className="icon-button vault-page-number"
                            aria-label={t("Page {0}", [number + 1])}
                            aria-current={
                              number === currentPage ? "page" : undefined
                            }
                            onClick={() => setPage(number)}
                          >
                            {number + 1}
                          </button>
                        </Fragment>
                      ))}
                      <button
                        type="button"
                        className="icon-button"
                        aria-label={t("Next page")}
                        disabled={currentPage === lastPage}
                        onClick={() => setPage(currentPage + 1)}
                      >
                        <Icon name="chevronRight" size={15} />
                      </button>
                    </nav>
                  )}
                </footer>
              )}
            </>
          ))}

        {view === "folders" && (
          <section className="vault-folders" aria-label={t("Vault folders")}>
            {projects.length === 0 ? (
              <ResultsEmptyState icon="folder" title={t("No projects yet")} />
            ) : (
              <ul className="rows">
                {projects.map((project) => {
                  const folder = project.documentsFolder;
                  const listing = listings[project.id];
                  const error =
                    listing && "error" in listing ? listing.error : undefined;
                  const retrying = retryingFolders.includes(project.id);
                  const pending =
                    Boolean(folder) &&
                    (!listing ||
                      (Boolean(error) &&
                        reads[project.id]?.revision !== revision));
                  return (
                    <li
                      key={project.id}
                      className="vault-folder-row"
                      title={error}
                    >
                      <ProjectMark project={project} />
                      <div className="row-text">
                        <div className="vault-folder-heading">
                          <span
                            className="truncate"
                            id={`vault-folder-${project.id}`}
                          >
                            {project.name}
                          </span>
                          {folder && (
                            <span className="row-sub truncate" role="status">
                              {error || retrying
                                ? t("The folder didn't open.")
                                : pending
                                  ? t("Reading the folder…")
                                  : t("Folder connected")}
                            </span>
                          )}
                          {(error || retrying) && (
                            <button
                              type="button"
                              className="link-button vault-folder-retry"
                              aria-label={t("Try again")}
                              aria-busy={pending || retrying}
                              aria-disabled={pending || retrying}
                              onClick={() => {
                                if (!pending && !retrying)
                                  retryFolder(project.id);
                              }}
                              aria-describedby={`vault-folder-${project.id}`}
                            >
                              <span
                                className="vault-retry-mark"
                                aria-hidden="true"
                              >
                                <Icon name="refresh" size={12} />
                                <span className="vault-retry-dots">
                                  <span />
                                  <span />
                                  <span />
                                </span>
                              </span>
                              <span className="vault-retry-label">
                                {t("Try again")}
                              </span>
                            </button>
                          )}
                        </div>
                        {folder ? (
                          <VaultFolderPath
                            key={folder}
                            folder={folder}
                            projectName={project.name}
                            notify={notify}
                          />
                        ) : (
                          <div className="vault-folder-path">
                            <span className="row-sub" role="status">
                              {t("No vault")}
                            </span>
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        className="icon-button"
                        aria-describedby={`vault-folder-${project.id}`}
                        aria-label={t(
                          folder ? "Change vault folder" : "Choose folder",
                        )}
                        data-tooltip={t(
                          folder ? "Change vault folder" : "Choose folder",
                        )}
                        onClick={() => setEditingFolder(project.id)}
                      >
                        <Icon
                          name={folder ? "arrowsSwap" : "folderPlus"}
                          size={15}
                        />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        )}
        {folderProject && (
          <Modal
            title={t("Notes folder for {0}", [folderProject.name])}
            onClose={() => setEditingFolder(null)}
          >
            <div className="modal-body vault-folder-form">
              <NotesFolderForm
                key={folderProject.id}
                project={folderProject}
                onSaved={() => {
                  setEditingFolder(null);
                  onChanged();
                }}
                notify={notify}
              />
            </div>
          </Modal>
        )}
      </div>
    </div>
  );
}
