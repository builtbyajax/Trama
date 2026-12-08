import { useState } from "react";
import { deleteTask, errorMessage } from "../lib/api";
import type { Task } from "../lib/types";
import { FormError } from "./FormError";
import { PendingButton } from "./PendingButton";
import { Modal, ModalActions } from "./Modal";
import { t } from "../lib/i18n";

/** Asks before a task leaves for good; nothing is deleted until the person confirms. */
export function TaskDelete({
  task,
  projectName,
  onBefore,
  onClose,
  onDeleted,
}: {
  task: Task;
  projectName?: string;
  /** Runs right before the deletion, e.g. to drop unsaved edits of the open task. */
  onBefore?: () => void;
  onClose: () => void;
  onDeleted: (task: Task) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <Modal
      title={t("Delete task?")}
      hideClose
      className="confirm-modal"
      onClose={onClose}
    >
      <div className="modal-body">
        <p className="modal-text">
          “{task.title}
          {t("” leaves the board of")} {projectName ?? t("this project")}{" "}
          {t(
            "with its briefing, annotations and activity. This can't be undone.",
          )}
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
            onBefore?.();
            deleteTask(task)
              .then(() => onDeleted(task))
              .catch((e) => {
                setError(errorMessage(e));
                setBusy(false);
              });
          }}
        >
          <span className="button-label">{t("Delete task")}</span>
        </PendingButton>
      </ModalActions>
    </Modal>
  );
}
