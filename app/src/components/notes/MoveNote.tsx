import { useState } from "react";
import { errorMessage } from "../../lib/api";
import { locale, t } from "../../lib/i18n";
import { folderOf, noteName } from "../../lib/markdown";
import { Field } from "../Field";
import { FormError } from "../FormError";
import { Icon } from "../Icon";
import { Modal, ModalActions } from "../Modal";
import { PendingButton } from "../PendingButton";
import { Select } from "../Select";

export function MoveNote({
  path,
  folders,
  onMove,
  onClose,
}: {
  path: string;
  folders: string[];
  onMove: (folder: string) => Promise<boolean>;
  onClose: () => void;
}) {
  const parent = folderOf(path);
  const [folder, setFolder] = useState(parent);
  const [moving, setMoving] = useState(false);
  const [error, setError] = useState("");
  const close = () => {
    if (!moving) onClose();
  };
  const options = [
    {
      value: "",
      label: t("Vault root"),
      icon: <Icon name="folder" size={14} />,
    },
    ...[...folders]
      .sort((a, b) => a.localeCompare(b, locale))
      .map((value) => ({
        value,
        label: value,
        icon: <Icon name="folder" size={14} />,
      })),
  ];

  return (
    <Modal title={t("Move {0}", [noteName(path)])} onClose={close}>
      <div className="modal-body">
        <Field label={t("Destination")}>
          {({ id, labelId }) => (
            <Select
              id={id}
              labelledBy={labelId}
              options={options}
              value={folder}
              onChange={(value) => {
                setFolder(value);
                setError("");
              }}
              search={t("Find folder…")}
              disabled={moving}
            />
          )}
        </Field>
        <FormError message={error} />
      </div>
      <ModalActions onCancel={close}>
        <PendingButton
          type="button"
          className="button primary"
          pending={moving}
          pendingLabel={t("Moving")}
          disabled={folder === parent}
          onClick={async () => {
            setMoving(true);
            setError("");
            try {
              if (await onMove(folder)) onClose();
            } catch (e) {
              setError(errorMessage(e));
            } finally {
              setMoving(false);
            }
          }}
        >
          <span className="button-label">{t("Move")}</span>
        </PendingButton>
      </ModalActions>
    </Modal>
  );
}
