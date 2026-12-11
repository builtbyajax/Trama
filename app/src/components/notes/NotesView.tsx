import { LoadingMark } from "../Loading";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { errorMessage, listDocuments, readDocument } from "../../lib/api";
import { noteName, parseMarkdown, slug, toggleTodo } from "../../lib/markdown";
import { animateVisiblePageReveal } from "../../lib/pageReveal";
import {
  type DocumentFile,
  type DocumentListing,
  type Project,
  type Task,
  type TaskDocument,
} from "../../lib/types";
import { Icon } from "../Icon";
import type { NoteContext } from "../Markdown";
import { ContextMenu } from "../Sidebar";
import {
  NoteAlert,
  NoteEditor,
  useEditorSync,
  useEditShortcuts,
} from "./NoteEditor";
import { NoteList, type List } from "./NoteList";
import { NoteMarks } from "./NoteMarks";
import { NotePage, NoteReader } from "./NotePage";
import { NoteTabs } from "./NoteTabs";
import { NoteArchive } from "./NoteArchive";
import { NameEntry } from "./NoteTree";
import { RemoveNote } from "./RemoveNote";
import { MoveNote } from "./MoveNote";
import { stored } from "../../lib/storage";
import { dualKey, followKey, lastKey, remember } from "./noteStorage";
import { useFindFlash } from "./useFindFlash";
import { useNoteFile } from "./useNoteFile";
import { useNoteMenus } from "./useNoteMenus";
import { useNoteTabs } from "./useNoteTabs";
import { useVaultActions } from "./useVaultActions";
import { t } from "../../lib/i18n";

export type NoteOpenRequest = {
  projectId: string;
  path: string;
  find?: string;
  edit?: boolean;
};

/**
 * The project's notes folder. Beside it, the files, the notes changed last and those attached to
 * tasks; the notes open in tabs, each read as a page with its headings as marks on the left.
 * Editing (⌘E) is its own screen: the Markdown alone or beside the page it makes, saved on its
 * own. The files are read again when the window comes back to the front, so edits made elsewhere
 * show up. The notes list takes the sidebar's place and follows the window's sidebar button (⌘B).
 */
export function NotesView({
  projectId,
  root,
  documents,
  tasks,
  revision,
  openRequest,
  onOpenRequestHandled,
  listHost,
  onFolderStatus,
  onOpenTask,
  onChanged,
  notify,
}: {
  projectId: string;
  /** The project's notes folder. */
  root: string;
  documents: TaskDocument[];
  tasks: Task[];
  revision: number;
  /** A note to open, asked from elsewhere (a task's attachment, a search in every vault). */
  openRequest: NoteOpenRequest | null;
  onOpenRequestHandled: (request: NoteOpenRequest) => void;
  /** The sidebar the list is drawn in, null until it mounts; undefined keeps it beside the note. */
  listHost?: HTMLElement | null;
  onFolderStatus: (
    folder:
      (Pick<Project, "id" | "documentsFolder"> & { ready: boolean }) | null,
  ) => void;
  onOpenTask: (task: Task) => void;
  /** A rename or deletion that may have changed the tasks' attachments. */
  onChanged: () => void;
  notify: (text: string, error?: boolean) => void;
}) {
  const [listing, setListing] = useState<DocumentListing | null>(null);
  const [listError, setListError] = useState("");
  const folderUnavailable = Boolean(listError && !listing);
  const hasListing = listing !== null;
  useLayoutEffect(() => {
    if (hasListing || folderUnavailable)
      onFolderStatus({
        id: projectId,
        documentsFolder: root,
        ready: hasListing,
      });
    return () => onFolderStatus(null);
  }, [hasListing, folderUnavailable, onFolderStatus, projectId, root]);
  const [editing, setEditing] = useState(false);
  const [openingNote, setOpeningNote] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [movingNote, setMovingNote] = useState<string | null>(null);
  const archiveTrigger = useRef<HTMLButtonElement>(null);
  const editingRef = useRef(editing);
  editingRef.current = editing;
  // Edit screen: the text with the page beside it, or the text alone.
  const [dual, setDual] = useState(() => stored(dualKey) !== "off");
  const { tabs, setTabs, hasSavedTabs } = useNoteTabs(projectId, listing);
  const [list, setList] = useState<List>("files");
  // While editing side by side, the reader follows the editor's scroll.
  const [follow, setFollow] = useState(() => stored(followKey) !== "off");
  const [query, setQuery] = useState("");
  const [closed, setClosed] = useState<Record<string, boolean>>({});
  const [treeOpen, setTreeOpen] = useState(false);
  const reader = useRef<HTMLDivElement>(null);
  const pane = useRef<HTMLElement>(null);
  useLayoutEffect(
    () => animateVisiblePageReveal(pane.current, ":scope > .note-tabs"),
    [],
  );
  const {
    path,
    setPath,
    file,
    setFile,
    fileError,
    setFileError,
    draft,
    setDraft,
    save,
    setSave,
    saveError,
    setSaveError,
    timer,
    latest,
    loadFile,
    flush,
    change,
  } = useNoteFile(projectId);
  const { setFind, flash, setFlash } = useFindFlash(reader, file);

  const loadList = useCallback(async () => {
    try {
      const loaded = await listDocuments(projectId);
      setListing((current) =>
        JSON.stringify(current) === JSON.stringify(loaded) ? current : loaded,
      );
      setListError("");
    } catch (e) {
      setListError(errorMessage(e));
    }
  }, [projectId]);
  useEffect(() => {
    void loadList();
  }, [loadList, root, revision]);
  useEffect(() => {
    const again = () => {
      void loadList();
      if (latest.current.path) void loadFile(latest.current.path);
    };
    window.addEventListener("focus", again);
    return () => window.removeEventListener("focus", again);
  }, [loadList, loadFile]);

  const notes = useMemo(() => listing?.notes ?? [], [listing]);
  const openSequence = useRef(0);
  const open = useCallback(
    async (
      target: string,
      heading: string | null = null,
      text: string | null = null,
      newTab = false,
    ) => {
      const sequence = ++openSequence.current;
      setOpeningNote(true);
      const from = latest.current.path;
      // Each explicit new tab stays open, even if another is requested while it loads.
      if (newTab && latest.current.draft === null)
        setTabs((current) =>
          current.includes(target) ? current : [...current, target],
        );
      let loaded: DocumentFile | null = null;
      let loadError = "";
      if (target !== from) {
        try {
          loaded = await readDocument(projectId, target);
        } catch (error) {
          loadError = errorMessage(error);
        }
      }
      if (sequence !== openSequence.current) return;
      if (!(await flush())) {
        if (sequence === openSequence.current) {
          setOpeningNote(false);
          notify(
            t("Save or discard your changes before opening another note."),
            true,
          );
        }
        return;
      }
      if (sequence !== openSequence.current) return;
      setTreeOpen(false);
      // A note opens in its tab when it has one, else in place of the current note.
      setTabs((current) => {
        if (current.includes(target)) return current;
        const at = from ? current.indexOf(from) : -1;
        if (newTab || at < 0) return [...current, target];
        return current.map((t, i) => (i === at ? target : t));
      });
      if (target !== from) {
        latest.current = { file: loaded, draft: null, path: target };
        setPath(target);
        setFile(loaded);
        setDraft(null);
        setSave("saved");
        setSaveError("");
        setFileError(loadError);
        remember(projectId, target);
        reader.current?.scrollTo({ top: 0 });
      } else {
        await loadFile(target);
      }
      if (sequence !== openSequence.current) return;
      setOpeningNote(false);
      if (text) setFind({ path: target, text, at: Date.now() });
      if (heading)
        requestAnimationFrame(() => {
          if (sequence !== openSequence.current) return;
          reader.current
            ?.querySelector(`#${CSS.escape(slug(heading))}`)
            ?.scrollIntoView({ block: "start" });
        });
    },
    [flush, loadFile, notify, projectId],
  );

  // Restore only open tabs. Pick a default note on the first visit to this project.
  const started = useRef(false);
  useEffect(() => {
    if (
      !listing ||
      path ||
      openRequest ||
      started.current ||
      openSequence.current !== 0
    )
      return;
    started.current = true;
    const last = stored(lastKey(projectId));
    const openTabs = tabs.filter((tab) => notes.includes(tab));
    const first = hasSavedTabs
      ? last && openTabs.includes(last)
        ? last
        : openTabs[0]
      : (last && notes.includes(last) && last) ||
        notes.find((n) => /(^|\/)(readme|index|leia-me)\.md$/i.test(n)) ||
        notes[0];
    if (first) void open(first);
  }, [hasSavedTabs, listing, notes, open, openRequest, path, projectId, tabs]);
  function closeArchive() {
    setArchiveOpen(false);
    requestAnimationFrame(() =>
      archiveTrigger.current?.focus({ preventScroll: true }),
    );
  }
  function moveTab(tab: string, target: string, after: boolean) {
    if (tab === target) return;
    setTabs((current) => {
      const from = current.indexOf(tab);
      const to = current.indexOf(target);
      if (from < 0 || to < 0) return current;
      const destination = to + Number(after) - Number(from < to);
      if (destination === from) return current;
      const next = [...current];
      next.splice(from, 1);
      next.splice(destination, 0, tab);
      return next;
    });
  }
  async function closeTab(target: string) {
    ++openSequence.current;
    setOpeningNote(false);
    const at = tabs.indexOf(target);
    const rest = tabs.filter((t) => t !== target);
    if (target !== path) {
      setTabs(rest);
      return true;
    }
    if (!(await flush())) {
      notify(t("Save or discard your changes before closing the note."), true);
      return false;
    }
    setTabs(rest);
    const next = rest[Math.max(0, at - 1)];
    if (next) {
      await open(next);
      return true;
    }
    latest.current = { file: null, draft: null, path: null };
    setPath(null);
    setFile(null);
    setEditing(false);
    return true;
  }
  const {
    creating,
    setCreating,
    renaming,
    setRenaming,
    removing,
    setRemoving,
    removeError,
    busy,
    startCreating,
    startRenaming,
    rename,
    move,
    confirmRemove,
    remove,
    create,
  } = useVaultActions({
    projectId,
    tabs,
    setTabs,
    setClosed,
    setQuery,
    setList,
    setPath,
    setFile,
    setDraft,
    setSave,
    setEditing,
    latest,
    timer,
    flush,
    open,
    loadList,
    onChanged,
    notify,
  });
  const { menu, setMenu, noteMenu, folderMenu, tabMenu } = useNoteMenus({
    root,
    tabs,
    path,
    setTabs,
    setEditing,
    open,
    closeTab,
    startCreating,
    startRenaming,
    startMoving: setMovingNote,
    confirmRemove,
    notify,
  });
  useEditShortcuts(latest, editingRef, setEditing);
  const handled = useRef<NoteOpenRequest | null>(null);
  useEffect(() => {
    if (!openRequest || handled.current === openRequest) return;
    handled.current = openRequest;
    onOpenRequestHandled(openRequest);
    const edit = openRequest.edit;
    const opening = open(openRequest.path, null, openRequest.find ?? null);
    const sequence = openSequence.current;
    void opening.then(() => {
      if (
        edit &&
        openSequence.current === sequence &&
        latest.current.file?.path === openRequest.path
      )
        setEditing(true);
    });
  }, [onOpenRequestHandled, openRequest, open]);

  const text = draft ?? file?.text ?? "";
  const doc = useMemo(() => parseMarkdown(text), [text]);
  const { area, sync, followEditor, jumpToSource } = useEditorSync({
    reader,
    follow,
    editing,
    text,
  });
  const context: NoteContext = {
    projectId,
    path: path ?? "",
    notes: listing?.notes ?? [],
    images: listing?.images ?? [],
    onOpenNote: (target, heading) => void open(target, heading),
    onToggle: file ? (line) => change(toggleTodo(text, line)) : undefined,
    onError: (message) => notify(message, true),
  };
  const attachedTo = path
    ? documents
        .filter((d) => d.path === path)
        .map((d) => tasks.find((t) => t.id === d.taskId))
        .filter((t): t is Task => Boolean(t))
    : [];

  const newEntry = creating && {
    folder: creating.folder,
    row: (
      <NameEntry
        kind={creating.kind}
        depth={creating.folder ? creating.folder.split("/").length : 0}
        onSubmit={(name) => void create(name)}
        onCancel={() => setCreating(null)}
      />
    ),
  };
  const renameEntry = renaming && {
    path: renaming,
    row: (folder: boolean, depth: number) => (
      <NameEntry
        key={renaming}
        kind={folder ? "folder" : "note"}
        depth={depth}
        initial={folder ? renaming.split("/").pop() : noteName(renaming)}
        onSubmit={(name) => void rename(renaming, name)}
        onCancel={() => setRenaming(null)}
      />
    ),
  };
  if (folderUnavailable)
    return (
      <div className="empty-state">
        <Icon name="warning" size={22} />
        <strong>{t("The notes folder didn't open")}</strong>
        <p>{listError}</p>
        <button className="button" onClick={() => void loadList()}>
          <span className="button-label">{t("Try again")}</span>
        </button>
      </div>
    );
  const discard = () => {
    setDraft(null);
    setSave("saved");
    setSaveError("");
    latest.current.draft = null;
    latest.current.file = null;
    setFile(null);
    if (path) void loadFile(path);
  };
  const keepMine = () => {
    if (!path) return;
    // Keep this text: take the version on disk as the base and save over it.
    void readDocument(projectId, path).then((disk) => {
      latest.current.file = disk;
      setFile(disk);
      void flush();
    });
  };
  const readerBox = (
    <NoteReader
      reader={reader}
      flash={flash}
      fileError={fileError}
      loading={openingNote && !file}
      path={path}
      onScroll={
        editing && dual
          ? () => requestAnimationFrame(() => sync("reader"))
          : undefined
      }
      onDoubleClick={(target) => {
        if (editing && follow) jumpToSource(target);
      }}
      onFlashEnd={() => setFlash(null)}
    >
      {file && (
        <NotePage
          file={file}
          editing={editing}
          doc={doc}
          context={context}
          attachedTo={attachedTo}
          onOpenTask={onOpenTask}
          onEdit={() => setEditing(true)}
        />
      )}
    </NoteReader>
  );
  const aside = listHost !== undefined;
  const noteList = (
    <NoteList
      projectId={projectId}
      listing={listing}
      notes={notes}
      documents={documents}
      tasks={tasks}
      path={path}
      query={query}
      onQuery={setQuery}
      list={list}
      onList={setList}
      closed={closed}
      onToggleFolder={(folder) =>
        setClosed((c) => ({ ...c, [folder]: !c[folder] }))
      }
      creating={creating}
      newEntry={newEntry || undefined}
      renameEntry={renameEntry || undefined}
      treeOpen={treeOpen}
      onOpen={open}
      onNoteMenu={noteMenu}
      onFolderMenu={folderMenu}
      onCreate={startCreating}
      onMove={(note, folder) =>
        void move(note, folder).catch((error) =>
          notify(errorMessage(error), true),
        )
      }
    />
  );
  return (
    <div
      className={`notes ${editing ? "editing" : ""} ${aside ? "tree-hidden aside" : ""}`}
    >
      {aside ? listHost && createPortal(noteList, listHost) : noteList}
      {treeOpen && (
        <button
          type="button"
          className="notes-scrim"
          aria-label={t("Close notes list")}
          tabIndex={-1}
          onClick={() => setTreeOpen(false)}
        />
      )}
      <section
        ref={pane}
        className="note-pane"
        aria-label={path ? noteName(path) : t("Note")}
      >
        {openingNote && file && (
          <div className="note-open-mark">
            <LoadingMark label={t("Reading…")} />
          </div>
        )}
        <NoteTabs
          tabs={tabs}
          path={path}
          file={file}
          editing={editing}
          save={save}
          root={root}
          onShowTree={() => setTreeOpen((v) => !v)}
          onOpen={(t) => void open(t)}
          onClose={(t) => void closeTab(t)}
          onMenu={tabMenu}
          onMove={moveTab}
          archiveOpen={archiveOpen}
          onShowArchive={(trigger) => {
            archiveTrigger.current = trigger;
            setArchiveOpen(true);
          }}
          onEdit={() => setEditing(true)}
          notify={notify}
        />
        {archiveOpen && (
          <NoteArchive
            projectId={projectId}
            tabs={tabs}
            activePath={path}
            activeText={file?.path === path ? text : null}
            onClose={closeArchive}
            onCloseTab={closeTab}
            onOpen={(note) => {
              closeArchive();
              void open(note);
            }}
          />
        )}
        <NoteAlert
          save={save}
          saveError={saveError}
          onRetry={() => void flush()}
          onDiscard={discard}
          onKeep={keepMine}
        />
        {editing && file ? (
          <NoteEditor
            area={area}
            notes={notes}
            path={file.path}
            text={text}
            dual={dual}
            follow={follow}
            onDual={setDual}
            onFollow={setFollow}
            onChange={change}
            onFlush={() => {
              // Blurring to a conflict action must not hide it before its click.
              if (save !== "conflict" && save !== "error") void flush();
            }}
            onDone={() => setEditing(false)}
            onScroll={() => requestAnimationFrame(followEditor)}
          >
            {readerBox}
          </NoteEditor>
        ) : (
          <div className="note-read">
            {readerBox}
            {file && (
              <NoteMarks
                key={file.path}
                headings={doc.headings.filter((h) => h.level <= 3)}
                reader={reader}
              />
            )}
          </div>
        )}
      </section>
      {removing && (
        <RemoveNote
          removing={removing}
          notes={notes}
          documents={documents}
          busy={busy}
          error={removeError}
          onClose={() => setRemoving(null)}
          onConfirm={() => void remove(removing.path)}
        />
      )}
      {movingNote && (
        <MoveNote
          key={movingNote}
          path={movingNote}
          folders={listing?.folders ?? []}
          onMove={(folder) => move(movingNote, folder)}
          onClose={() => setMovingNote(null)}
        />
      )}
      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          className={
            menu.trigger.closest(".sidebar") ? "sidebar-popover" : undefined
          }
          label={menu.label}
          items={menu.items}
          onClose={(restoreFocus) => {
            if (restoreFocus) menu.trigger.focus();
            setMenu(null);
          }}
        />
      )}
    </div>
  );
}
