import { useEffect, useState, type FormEvent } from "react";
import { useBranches } from "../hooks/useBranches";
import { saveTask, errorMessage } from "../lib/api";
import {
  emptyInput,
  type Category,
  type Goal,
  type Project,
  type Task,
  type TaskStatus,
} from "../lib/types";
import { FormError } from "./FormError";
import { PendingButton } from "./PendingButton";
import { Field } from "./Field";
import { Modal, ModalActions } from "./Modal";
import { Select } from "./Select";
import { categoryNames, TaskFields } from "./TaskFields";
import { t } from "../lib/i18n";

export function TaskComposer({
  projects,
  categories,
  goals,
  projectId,
  status,
  branch = null,
  goalId = null,
  onClose,
  onSaved,
}: {
  projects: Project[];
  categories: Category[];
  goals: Goal[];
  projectId: string;
  status: TaskStatus;
  /** Starts on this branch, e.g. the one the board is filtered by. */
  branch?: string | null;
  /** Starts in this goal, e.g. the one the board is filtered by. */
  goalId?: string | null;
  onClose: () => void;
  onSaved: (task: Task) => void;
}) {
  const [input, setInput] = useState(() => ({
    ...emptyInput(projectId, status),
    repositoryBranch: branch,
    goalId,
  }));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const project = projects.find((p) => p.id === input.projectId);
  const branches = useBranches(project);
  // A branch that left the repository cannot be chosen.
  const stale = Boolean(
    branches &&
    input.repositoryBranch &&
    !branches.includes(input.repositoryBranch),
  );
  useEffect(() => {
    if (stale) setInput((v) => ({ ...v, repositoryBranch: null }));
  }, [stale]);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      onSaved(await saveTask(input));
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={t("New task")}
      onClose={onClose}
      className="task-modal"
      hideClose
    >
      <form className="modal-form" onSubmit={submit}>
        <div className="modal-body scroll">
          <div className="form-row">
            <Field label={t("Project")} className="grow">
              {({ id, labelId }) => (
                <Select
                  id={id}
                  labelledBy={labelId}
                  value={input.projectId}
                  options={projects.map((p) => ({
                    value: p.id,
                    label: p.name,
                  }))}
                  onChange={(value) =>
                    setInput({
                      ...input,
                      projectId: value,
                      repositoryBranch: null,
                      goalId: null,
                    })
                  }
                />
              )}
            </Field>
          </div>
          <TaskFields
            input={input}
            onChange={setInput}
            categories={categoryNames(categories, input.projectId)}
            allStates={false}
            autoFocus
            branches={project?.repositoryPath ? branches : undefined}
            goals={goals.filter((g) => g.projectId === input.projectId)}
          />
          <FormError message={error} />
        </div>
        <ModalActions
          onCancel={onClose}
          leading={
            input.status === "backlog"
              ? t("The task waits in Backlog until you move it to To do.")
              : t("The task joins the project's queue.")
          }
        >
          <PendingButton
            type="submit"
            className="button primary"
            pending={busy}
            pendingLabel={t("Creating")}
          >
            <span className="button-label">{t("Create task")}</span>
          </PendingButton>
        </ModalActions>
      </form>
    </Modal>
  );
}
