import { LoadingMark, SkeletonLine } from "../Loading";
import { useEffect, useState } from "react";
import { searchKey } from "../../hooks/usePopover";
import { errorMessage, listDocuments, searchDocuments } from "../../lib/api";
import { folderOf, noteName } from "../../lib/markdown";
import type {
  DocumentHit,
  DocumentListing,
  Project,
  TaskDocument,
  Task,
} from "../../lib/types";
import { ago } from "../../lib/types";
import { Icon, StatusIcon } from "../Icon";
import { ProjectMark } from "../ProjectMark";
import { Segmented } from "../Segmented";
import { Select } from "../Select";
import { Highlight } from "./textSearch";
import { t } from "../../lib/i18n";

type Listing = DocumentListing | { error: string };
type VaultRead = { folder: string; revision: number; listing: Listing };
type Sort = "edited" | "name";
const pageSize = 80;
type Row = { project: Project; path: string; modified: number };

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
  onOpen,
}: {
  projects: Project[];
  tasks: Task[];
  documents: TaskDocument[];
  revision: number;
  /** Opens a project's notes, on a note and the text searched when given. */
  onOpen: (
    projectId: string,
    path?: string,
    find?: string,
    edit?: boolean,
  ) => void;
}) {
  const vaults = projects.filter((p) => p.documentsFolder);
  const without = projects.filter((p) => !p.documentsFolder);
  const [reads, setReads] = useState<Record<string, VaultRead>>({});
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<Record<string, DocumentHit[]> | null>(null);
  const [only, setOnly] = useState("");
  const [sort, setSort] = useState<Sort>("edited");
  const [page, setPage] = useState(0);
  const key = vaults.map((p) => `${p.id}:${p.documentsFolder}`).join("|");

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
    const text = query.trim();
    if (text.length < 2) {
      setHits(null);
      return;
    }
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
      ).then((all) => active && setHits(Object.fromEntries(all)));
    }, 180);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [key, query]);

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
  const failed = vaults.filter((p) => {
    const listing = listings[p.id];
    return listing && "error" in listing;
  });
  const reading = vaults.some(
    (p) => !listings[p.id] || reads[p.id].revision !== revision,
  );
  const hasReadableVault = shownVaults.some((p) => {
    const listing = listings[p.id];
    return listing && !("error" in listing);
  });

  const needle = searchKey(query);
  const searching =
    Boolean(needle) && hits === null && query.trim().length >= 2;
  const rows: (Row & { excerpt?: string })[] = shownVaults.flatMap(
    (project) => {
      const listing = listings[project.id];
      if (!listing || "error" in listing) return [];
      const found = needle
        ? new Map(
            (hits?.[project.id] ?? []).map((h) => [h.path, h.excerpt] as const),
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
  const total = vaults.reduce((sum, p) => {
    const listing = listings[p.id];
    return sum + (listing && "notes" in listing ? listing.notes.length : 0);
  }, 0);
  const vaultCount = vaults.length;
  const noteTotalLabel =
    total === 1
      ? vaultCount === 1
        ? t("1 note in 1 project")
        : t("1 note in {0} projects", [vaultCount])
      : vaultCount === 1
        ? t("{0} notes in 1 project", [total])
        : t("{0} notes in {1} projects", [total, vaultCount]);

  const tasksOf = (projectId: string, path: string) =>
    tasks.filter(
      (task) =>
        task.projectId === projectId &&
        documents.some((d) => d.taskId === task.id && d.path === path),
    );

  return (
    <div className="page scroll vaults-page">
      <div className="page-inner wide">
        <header className="vaults-head">
          <h1>{t("Vaults")}</h1>
          {vaults.length > 0 &&
            (reading || searching ? (
              <LoadingMark
                label={reading ? t("Reading the folder…") : t("Searching…")}
              />
            ) : (
              <span role="status">{failed.length === 0 && noteTotalLabel}</span>
            ))}
        </header>

        {vaults.length === 0 ? (
          <div className="empty-state">
            <Icon name="vault" size={22} />
            <strong>{t("No project has a vault")}</strong>
            <p>
              {t(
                "Each project can point to a folder of .md notes. Choose a project's folder below.",
              )}
            </p>
          </div>
        ) : (
          <>
            <div className="vaults-tools">
              {vaults.length > 1 && (
                <Segmented
                  className="round"
                  size="small"
                  label={t("Project")}
                  value={selectedVault}
                  onChange={(value) => {
                    setOnly(value);
                    setPage(0);
                  }}
                  options={[
                    { value: "", label: t("All") },
                    ...vaults.map((p) => ({ value: p.id, label: p.name })),
                  ]}
                />
              )}
              <Select
                className="round"
                size="sm"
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
              <label className="vaults-search">
                <Icon name="search" size={13} />
                <input
                  type="search"
                  aria-label={t("Search all vaults")}
                  placeholder={t("Search all vaults")}
                  value={query}
                  spellCheck={false}
                  autoComplete="off"
                  onChange={(event) => {
                    setQuery(event.target.value);
                    setHits(null);
                    setPage(0);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Escape" && query) {
                      event.stopPropagation();
                      setQuery("");
                      setPage(0);
                    }
                  }}
                />
              </label>
            </div>

            <div className="vault-table" role="table" aria-label={t("Notes")}>
              <div className="vault-tr head" role="row">
                <span role="columnheader">{t("Note")}</span>
                <span role="columnheader">{t("Tasks")}</span>
                <span role="columnheader">{t("Project")}</span>
                <span role="columnheader">{t("Folder")}</span>
                <span role="columnheader" className="end">
                  {t("Edited")}
                </span>
              </div>
              {rows.slice(firstRow, firstRow + pageSize).map((row) => {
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
                        row.excerpt ? query.trim() : undefined,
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
                              query={query}
                            />
                          </span>
                          {row.excerpt && (
                            <span className="vault-excerpt truncate">
                              <Highlight text={row.excerpt} query={query} />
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
              {lastPage > 0 && (
                <div className="vault-pages">
                  <button
                    type="button"
                    className="button small"
                    disabled={currentPage === 0}
                    onClick={() => setPage(currentPage - 1)}
                  >
                    {t("Previous page")}
                  </button>
                  <span role="status">
                    {firstRow + 1}–{Math.min(firstRow + pageSize, rows.length)}{" "}
                    / {rows.length}
                  </span>
                  <button
                    type="button"
                    className="button small"
                    disabled={currentPage === lastPage}
                    onClick={() => setPage(currentPage + 1)}
                  >
                    {t("Next page")}
                  </button>
                </div>
              )}
              {rows.length === 0 &&
                (reading || searching || hasReadableVault) &&
                (reading || searching ? (
                  Array.from({ length: 4 }, (_, index) => (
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
                  ))
                ) : (
                  <p className="vault-empty">
                    {needle
                      ? t("No notes with that name or text.")
                      : t("No .md notes in this folder.")}
                  </p>
                ))}
              {failed.map((project) => (
                <div
                  key={project.id}
                  className="vault-foot"
                  title={(listings[project.id] as { error: string }).error}
                >
                  <ProjectMark project={project} />
                  <span>{project.name}</span>
                  <span className="vault-none">
                    {t("The folder didn't open.")}
                  </span>
                </div>
              ))}
            </div>
          </>
        )}

        {without.length > 0 && (
          <div className="vault-foot without">
            <span className="vault-none">{t("No vault")}</span>
            {without.map((project) => (
              <button
                key={project.id}
                type="button"
                className="vault-choose"
                onClick={() => onOpen(project.id)}
              >
                <ProjectMark project={project} />
                <span className="truncate button-label">{project.name}</span>
                <span className="vault-choose-act button-label">
                  {t("Choose folder")}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
