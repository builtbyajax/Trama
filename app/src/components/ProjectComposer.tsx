import { useRef, useState, type FormEvent } from "react";
import {
  chooseDirectory,
  deleteProject,
  saveProject,
  validateRepository,
  errorMessage,
} from "../lib/api";
import type { Project } from "../lib/types";
import { FormError } from "./FormError";
import { PendingButton } from "./PendingButton";
import { AppearancePicker } from "./AppearancePicker";
import { Field } from "./Field";
import { Icon } from "./Icon";
import { Modal, ModalActions } from "./Modal";
export { ColorPicker } from "./ColorPicker";
import { t } from "../lib/i18n";

/**
 * Creates or edits a project. Tasks belong to the project, not to the folder, so pointing it at
 * a repository that moved keeps the whole board and its activity.
 */
export function ProjectComposer({
  project,
  defaultColor = 0,
  onClose,
  onSaved,
  onDelete,
}: {
  project?: Project;
  /** Color offered to a new project: the least used one. */
  defaultColor?: number;
  onClose: () => void;
  onSaved: (project: Project) => void;
  onDelete?: (project: Project) => void;
}) {
  const [name, setName] = useState(project?.name ?? "");
  const nameFocused = useRef(false);
  const [path, setPath] = useState(project?.repositoryPath ?? "");
  const [color, setColor] = useState(project?.color ?? defaultColor);
  const [icon, setIcon] = useState<string | null>(
    project ? project.icon : "folder",
  );
  const [notesFolder, setNotesFolder] = useState(
    project?.documentsFolder ?? "",
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const repositoryFolderLabel = t(
    path ? "Change repository folder" : "Choose repository folder",
  );
  const notesFolderLabel = t(
    notesFolder ? "Change notes folder" : "Choose notes folder",
  );
  async function choose() {
    try {
      const chosen = await chooseDirectory();
      if (chosen) setPath(chosen);
    } catch (e) {
      setError(errorMessage(e));
    }
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (path.trim()) await validateRepository(path.trim());
      onSaved(
        await saveProject(
          name,
          path.trim() || null,
          color,
          project?.id,
          notesFolder.trim() || null,
          icon,
        ),
      );
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={project ? t("Edit project") : t("Add project")}
      onClose={onClose}
      className="project-modal project-composer"
      hideClose
    >
      <form className="modal-form" onSubmit={submit}>
        <div className="modal-body scroll">
          <Field label={t("Project name")}>
            {({ id }) => (
              <input
                id={id}
                autoFocus
                data-autofocus
                required
                autoComplete="off"
                maxLength={80}
                value={name}
                onFocus={(event) => {
                  if (project && !nameFocused.current) {
                    const input = event.currentTarget;
                    input.setSelectionRange(
                      input.value.length,
                      input.value.length,
                    );
                  }
                  nameFocused.current = true;
                }}
                onChange={(e) => setName(e.target.value)}
                placeholder={t("E.g. Atlas")}
              />
            )}
          </Field>
          <AppearancePicker
            name={name}
            color={color}
            icon={icon}
            onColor={setColor}
            onIcon={setIcon}
          />
          <section
            className="project-folders"
            aria-label={t("Folders · optional")}
          >
            <h3>{t("Folders · optional")}</h3>
            <div className="project-folder-row">
              <Icon name="branch" size={17} />
              <span
                className="project-folder-detail"
                data-tooltip={path || undefined}
              >
                {t("Local repository")}
              </span>
              <button
                type="button"
                className="icon-button"
                aria-label={repositoryFolderLabel}
                data-tooltip={repositoryFolderLabel}
                onClick={choose}
              >
                <Icon name={path ? "arrowsSwap" : "folderPlus"} size={15} />
              </button>
            </div>
            <div className="project-folder-row">
              <Icon name="book" size={17} />
              <span
                className="project-folder-detail"
                data-tooltip={notesFolder || undefined}
              >
                {t("Notes")}
              </span>
              <button
                type="button"
                className="icon-button"
                aria-label={notesFolderLabel}
                data-tooltip={notesFolderLabel}
                onClick={() =>
                  void chooseDirectory(t("Project notes folder"))
                    .then((chosen) => chosen && setNotesFolder(chosen))
                    .catch((e) => setError(errorMessage(e)))
                }
              >
                <Icon
                  name={notesFolder ? "arrowsSwap" : "folderPlus"}
                  size={15}
                />
              </button>
            </div>
          </section>
          <FormError message={error} />
        </div>
        <ModalActions
          onCancel={onClose}
          leading={
            project &&
            onDelete && (
              <button
                type="button"
                className="button danger"
                onClick={() => onDelete(project)}
              >
                <span className="button-label">{t("Delete project…")}</span>
              </button>
            )
          }
        >
          <PendingButton
            type="submit"
            className="button primary"
            pending={busy}
            pendingLabel={project ? t("Saving") : t("Creating")}
          >
            <span className="button-label">
              {project ? t("Save project") : t("Create project")}
            </span>
          </PendingButton>
        </ModalActions>
      </form>
    </Modal>
  );
}

/** Confirmation before a project and everything in it is removed. */
export function ProjectDelete({
  project,
  taskCount,
  onClose,
  onDeleted,
}: {
  project: Project;
  taskCount: number;
  onClose: () => void;
  onDeleted: (project: Project) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <Modal
      title={t("Delete project?")}
      hideClose
      className="confirm-modal"
      onClose={onClose}
    >
      <div className="modal-body">
        <p className="modal-text">
          “{project.name}
          {t("” leaves Trama with")}{" "}
          {taskCount === 0
            ? t("its categories")
            : taskCount === 1
              ? t("1 task, its briefing, annotations and activity")
              : t("{0} tasks, their briefings, annotations and activity", [
                  taskCount,
                ])}
          {t(". The repository folder is not touched. This can't be undone.")}
        </p>
        <FormError message={error} />
      </div>
      <ModalActions onCancel={onClose}>
        <PendingButton
          type="button"
          className="button danger"
          pending={busy}
          pendingLabel={t("Deleting")}
          onClick={() => {
            setBusy(true);
            deleteProject(project.id)
              .then(() => onDeleted(project))
              .catch((e) => {
                setError(errorMessage(e));
                setBusy(false);
              });
          }}
        >
          <span className="button-label">{t("Delete project")}</span>
        </PendingButton>
      </ModalActions>
    </Modal>
  );
}
