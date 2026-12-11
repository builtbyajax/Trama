import { useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { searchKey } from "../hooks/usePopover";
import {
  createArea,
  createCategory,
  deleteAreas,
  deleteCategories,
  errorMessage,
} from "../lib/api";
import { categoryIcon, isDefaultCategory } from "../lib/categories";
import { locale, t } from "../lib/i18n";
import { shortcutLabel } from "../lib/shortcuts";
import type { Area, Category } from "../lib/types";
import { AreaMark } from "./AreaMark";
import { Field } from "./Field";
import { FormError } from "./FormError";
import { Icon } from "./Icon";
import { Modal, ModalActions } from "./Modal";
import { PendingButton } from "./PendingButton";
import { Select } from "./Select";

export function ProjectLabelsManager({
  kind,
  projectId,
  entries,
  onClose,
  onChanged,
}: {
  kind: "categories" | "areas";
  projectId: string;
  entries: (Category | Area)[];
  onClose: () => void;
  onChanged: (message: string, removed?: string[]) => Promise<void>;
}) {
  const categories = kind === "categories";
  const own = entries
    .filter((entry) => entry.projectId === projectId)
    .sort((a, b) => a.name.localeCompare(b.name, locale));
  const [query, setQuery] = useState("");
  const [selecting, setSelecting] = useState(false);
  const [selection, setSelection] = useState<string[]>([]);
  const [removing, setRemoving] = useState<string[]>([]);
  const [target, setTarget] = useState("");
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const search = useRef<HTMLInputElement>(null);
  const selectionToggle = useRef<HTMLButtonElement>(null);
  const confirmation = useRef<HTMLParagraphElement>(null);
  const confirming = removing.length > 0;
  useLayoutEffect(() => {
    (confirming
      ? confirmation
      : selecting
        ? selectionToggle
        : search
    ).current?.focus();
  }, [confirming, selecting]);

  const canDelete = (name: string) => !categories || !isDefaultCategory(name);
  const key = searchKey(query);
  const shown = own.filter(({ name }) => searchKey(name).includes(key));
  const visibleNames = shown.map(({ name }) => name).filter(canDelete);
  const selected = own
    .map(({ name }) => name)
    .filter((name) => selection.includes(name));
  const allVisible =
    visibleNames.length > 0 &&
    visibleNames.every((name) => selected.includes(name));
  const fresh =
    query.trim() && !own.some(({ name }) => searchKey(name) === key)
      ? query.trim()
      : null;
  const remaining = own.filter(({ name }) => !removing.includes(name));
  const affected = own
    .filter(({ name }) => removing.includes(name))
    .reduce((count, entry) => count + entry.taskCount, 0);
  const targetValid = remaining.some(({ name }) => name === target);
  const needsTarget = categories && affected > 0;
  const searchLabel = t(
    categories ? "Search or create a category" : "Search or create an area",
  );
  const toggleVisibleLabel = t(
    allVisible ? "Deselect visible items" : "Select visible items",
  );

  function toggleMode() {
    if (selecting) setSelection([]);
    setSelecting(!selecting);
  }

  function toggleVisible() {
    setSelection((names) =>
      allVisible
        ? names.filter((name) => !visibleNames.includes(name))
        : [...new Set([...names, ...visibleNames])],
    );
  }

  async function create(event?: FormEvent) {
    event?.preventDefault();
    if (!fresh || creating || selecting) return;
    setCreating(true);
    setError("");
    try {
      const createEntry = categories ? createCategory : createArea;
      await createEntry(projectId, fresh);
      setQuery("");
      await onChanged(t("“{0}” was created.", [fresh]));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setCreating(false);
    }
  }

  function close() {
    if (busy || creating) return;
    if (!confirming) {
      onClose();
      return;
    }
    setRemoving([]);
    setError("");
  }

  function startDeletion() {
    setRemoving(selected);
    setTarget("");
    setError("");
  }

  async function confirm() {
    if (busy || !confirming || (needsTarget && !targetValid)) return;
    setBusy(true);
    setError("");
    try {
      if (categories) {
        await deleteCategories(
          projectId,
          removing,
          targetValid ? target : null,
        );
      } else {
        await deleteAreas(projectId, removing);
      }
      const message =
        removing.length === 1
          ? t("“{0}” was deleted.", [removing[0]])
          : t(categories ? "{0} categories deleted." : "{0} areas deleted.", [
              removing.length,
            ]);
      await onChanged(message, removing);
      setSelection([]);
      setRemoving([]);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title={
        confirming
          ? removing.length === 1
            ? t("Delete “{0}”?", [removing[0]])
            : t(categories ? "Delete {0} categories?" : "Delete {0} areas?", [
                removing.length,
              ])
          : t(categories ? "Manage categories" : "Manage areas")
      }
      onClose={close}
      className="categories-modal"
      hideClose={confirming}
    >
      {confirming ? (
        <>
          <div className="modal-body">
            <p className="modal-text" ref={confirmation} tabIndex={-1}>
              {affected === 0
                ? t("The selected items will be removed from this project.")
                : categories
                  ? affected === 1
                    ? t("One task will move to the category you choose.")
                    : t("{0} tasks will move to the category you choose.", [
                        affected,
                      ])
                  : affected === 1
                    ? t("One task will stay in the project without an area.")
                    : t("{0} tasks will stay in the project without an area.", [
                        affected,
                      ])}
            </p>
            {needsTarget &&
              (remaining.length > 0 ? (
                <Field label={t("Move the tasks to")}>
                  {({ id, labelId }) => (
                    <Select
                      id={id}
                      labelledBy={labelId}
                      value={targetValid ? target : ""}
                      options={[
                        { value: "", label: t("Choose a category") },
                        ...remaining.map(({ name }) => ({
                          value: name,
                          label: name,
                        })),
                      ]}
                      onChange={setTarget}
                      disabled={busy}
                    />
                  )}
                </Field>
              ) : (
                <p className="form-error">
                  {t(
                    "Create a replacement category before deleting the selection.",
                  )}
                </p>
              ))}
            <FormError message={error} />
          </div>
          <ModalActions onCancel={close}>
            <PendingButton
              type="button"
              className="button danger"
              disabled={needsTarget && !targetValid}
              pending={busy}
              pendingLabel={t("Deleting")}
              onClick={() => void confirm()}
            >
              <span className="button-label">{t("Delete")}</span>
            </PendingButton>
          </ModalActions>
        </>
      ) : (
        <>
          <div
            className="modal-body category-manager"
            onKeyDown={(event) => {
              if (event.key !== "Escape" || !selecting) return;
              event.preventDefault();
              event.stopPropagation();
              toggleMode();
            }}
          >
            <div className="category-toolbar">
              <div
                className="category-toolbar-content"
                data-selecting={selecting || undefined}
              >
                <form
                  className="category-search"
                  inert={selecting}
                  onSubmit={(event) => void create(event)}
                >
                  <Icon name="search" size={14} />
                  <input
                    data-autofocus
                    ref={search}
                    aria-label={searchLabel}
                    aria-describedby={
                      error ? "category-create-error" : undefined
                    }
                    aria-invalid={error ? true : undefined}
                    autoComplete="off"
                    spellCheck={false}
                    maxLength={80}
                    placeholder={searchLabel + "…"}
                    value={query}
                    onChange={(event) => {
                      setQuery(event.target.value);
                      setError("");
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Escape" && query) {
                        event.preventDefault();
                        event.stopPropagation();
                        setQuery("");
                        setError("");
                      }
                    }}
                  />
                </form>
                <div className="category-selection" inert={!selecting}>
                  <span role="status" className="truncate">
                    {selected.length
                      ? t("{0} selected", [selected.length])
                      : t("Bulk selection")}
                  </span>
                  <button
                    type="button"
                    className="icon-button small"
                    aria-label={toggleVisibleLabel}
                    data-tooltip={toggleVisibleLabel}
                    disabled={visibleNames.length === 0}
                    onClick={toggleVisible}
                  >
                    <Icon
                      name={allVisible ? "close" : "listChecks"}
                      size={14}
                    />
                  </button>
                  <button
                    type="button"
                    className="icon-button small danger-hover"
                    aria-label={t("Delete selected")}
                    data-tooltip={t("Delete selected")}
                    disabled={selected.length === 0}
                    onClick={startDeletion}
                  >
                    <Icon name="trash" size={14} />
                  </button>
                </div>
              </div>
              <button
                ref={selectionToggle}
                type="button"
                className="icon-button category-selection-toggle"
                aria-label={t("Bulk selection")}
                aria-pressed={selecting}
                data-tooltip={t(
                  selecting ? "Exit selection" : "Bulk selection",
                )}
                disabled={creating || (!selecting && visibleNames.length === 0)}
                onClick={toggleMode}
              >
                <Icon name={selecting ? "logOut" : "listChecks"} size={15} />
              </button>
            </div>
            <FormError
              message={selecting ? "" : error}
              id="category-create-error"
            />
            <ul
              className="category-list scroll"
              data-reserve-create-row={
                selecting && Boolean(fresh) && shown.length > 0 ? "" : undefined
              }
              aria-label={t(
                categories ? "Project categories" : "Project areas",
              )}
            >
              {fresh && !selecting && (
                <li>
                  <PendingButton
                    type="button"
                    className="category-create"
                    pending={creating}
                    pendingLabel={t("Creating")}
                    onClick={() => void create()}
                  >
                    <Icon name="plus" size={13} />
                    <span className="truncate button-label">
                      {t(
                        categories
                          ? "Create category “{0}”"
                          : "Create area “{0}”",
                        [fresh],
                      )}
                    </span>
                    <kbd>{shortcutLabel(["enter"])}</kbd>
                  </PendingButton>
                </li>
              )}
              {shown.map(({ name, taskCount }) => {
                const content = (
                  <>
                    {categories ? (
                      <Icon name={categoryIcon(name)} size={14} />
                    ) : (
                      <AreaMark area={name} />
                    )}
                    <span className="truncate">{name}</span>
                    <span className="category-count">
                      {taskCount === 0
                        ? t("no tasks")
                        : taskCount === 1
                          ? t("1 task")
                          : t("{0} tasks", [taskCount])}
                    </span>
                  </>
                );
                return (
                  <li key={name}>
                    {selecting && canDelete(name) ? (
                      <button
                        type="button"
                        className="category-row"
                        aria-pressed={selected.includes(name)}
                        onClick={() =>
                          setSelection((names) =>
                            names.includes(name)
                              ? names.filter((value) => value !== name)
                              : [...names, name],
                          )
                        }
                      >
                        {content}
                      </button>
                    ) : (
                      <div className="category-row">{content}</div>
                    )}
                  </li>
                );
              })}
            </ul>
            {!shown.length && (!fresh || selecting) && (
              <p className="muted">
                {t(
                  own.length
                    ? "No results."
                    : categories
                      ? "No categories."
                      : "No areas.",
                )}
              </p>
            )}
          </div>
        </>
      )}
    </Modal>
  );
}
