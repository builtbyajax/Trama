import { useState, type FormEvent } from "react";
import {
  chooseDirectory,
  errorMessage,
  folderExample,
  saveProject,
} from "../../lib/api";
import { isMac } from "../../lib/shortcuts";
import type { Project } from "../../lib/types";
import { Icon } from "../Icon";
import { t } from "../../lib/i18n";

/** A project without a notes folder yet: one vault per project, chosen in the file browser or
 * typed. */
export function NotesFolderForm({
  project,
  onSaved,
  notify,
}: {
  project: Project;
  onSaved: () => void;
  notify: (message: string, error?: boolean) => void;
}) {
  const [path, setPath] = useState(project.documentsFolder ?? "");
  const [busy, setBusy] = useState(false);
  async function selectFolder(typedPath?: string) {
    if (busy) return;
    setBusy(true);
    try {
      const folder =
        typedPath ??
        (await chooseDirectory(t("Notes folder for {0}", [project.name])));
      if (!folder) return;
      await saveProject(
        project.name,
        project.repositoryPath,
        project.color,
        project.id,
        folder,
      );
      onSaved();
    } catch (e) {
      notify(errorMessage(e), true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <form
        className="input-row"
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          if (path.trim()) void selectFolder(path.trim());
        }}
      >
        <input
          data-autofocus
          disabled={busy}
          aria-label={t("Notes folder path")}
          placeholder={folderExample()}
          spellCheck={false}
          value={path}
          onChange={(event) => setPath(event.target.value)}
        />
        <button
          type="button"
          className="button primary"
          disabled={busy}
          onClick={() => void selectFolder()}
        >
          <Icon
            name={project.documentsFolder ? "arrowsSwap" : "folderPlus"}
            size={14}
          />
          <span className="button-label">{t("Choose…")}</span>
        </button>
      </form>
      <p className="notes-setup-hint">
        {isMac
          ? t("Choose in Finder, or type the path and press ↩.")
          : t("Choose in Explorer, or type the path and press Enter.")}
      </p>
    </>
  );
}

export function ProjectNotesSetup(
  props: Parameters<typeof NotesFolderForm>[0],
) {
  return (
    <div className="empty-state notes-setup">
      <Icon name="vault" size={24} />
      <strong>
        {t("Choose the notes folder for")} {props.project.name}
      </strong>
      <p>
        {t(
          "The folder you choose becomes the project's vault: the .md notes in it and its subfolders show up here to read, search and edit. Hidden folders are left out.",
        )}
      </p>
      <NotesFolderForm {...props} />
    </div>
  );
}
