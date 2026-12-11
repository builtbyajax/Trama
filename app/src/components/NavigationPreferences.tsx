import { t } from "../lib/i18n";
import {
  gestureModifiers,
  gesturesConflict,
  type NavigationGestures,
} from "../lib/navigationGestures";
import { isMac } from "../lib/shortcuts";
import { Select } from "./Select";

const keyLabels = {
  alt: isMac ? "Option (⌥)" : "Alt",
  shift: isMac ? "Shift (⇧)" : "Shift",
  mod: isMac ? "Command (⌘)" : "Ctrl",
};
const modifierOptions = gestureModifiers.map((value) => ({
  value,
  label: keyLabels[value],
}));

export function NavigationPreferences({
  value,
  onChange,
  notify,
}: {
  value: NavigationGestures;
  onChange: (value: NavigationGestures) => void;
  notify: (message: string, error: boolean) => void;
}) {
  function change(next: Partial<NavigationGestures>) {
    const updated = { ...value, ...next };
    if (gesturesConflict(updated)) {
      notify(
        t(
          "Choose a different key for page swiping or turn off goal board scrolling.",
        ),
        true,
      );
      return;
    }
    onChange(updated);
  }

  return (
    <>
      <section
        className="settings-group"
        aria-labelledby="navigation-pages-heading"
      >
        <h2 id="navigation-pages-heading">{t("Switch pages")}</h2>
        <p className="muted small">
          {t(
            "Hold the key you choose below and use your gesture. Move left or right to switch tabs, or up or down to move through sidebar items.",
          )}
        </p>
        <ul className="settings-list">
          <li className="settings-row">
            <span id="navigation-gesture-key" className="settings-text">
              {t("Navigation modifier")}
            </span>
            <Select
              labelledBy="navigation-gesture-key"
              size="sm"
              align="end"
              options={modifierOptions}
              value={value.navigationKey}
              onChange={(navigationKey) => change({ navigationKey })}
            />
          </li>
          <li className="settings-row">
            <div className="settings-text">
              <span id="navigation-gesture-mode">
                {t("Navigation gesture")}
              </span>
              <span id="navigation-gesture-description" className="muted small">
                {value.mode === "drag"
                  ? t(
                      "Hold the modifier and drag with the primary mouse button.",
                    )
                  : t(
                      "Hold the modifier and swipe on the trackpad without clicking.",
                    )}
              </span>
            </div>
            <Select<NavigationGestures["mode"]>
              labelledBy="navigation-gesture-mode"
              describedBy="navigation-gesture-description"
              size="sm"
              align="end"
              options={[
                { value: "drag", label: t("Click and drag") },
                { value: "swipe", label: t("Two-finger swipe") },
              ]}
              value={value.mode}
              onChange={(mode) => change({ mode })}
            />
          </li>
        </ul>
      </section>
      <section
        className="settings-group"
        aria-labelledby="navigation-board-heading"
      >
        <h2 id="navigation-board-heading">{t("Goal board")}</h2>
        <div className="settings-row">
          <div className="settings-text">
            <span id="navigation-board-key">
              {t("Scroll to open or close the board")}
            </span>
            <span className="muted small">
              {t(
                "Hold the modifier while scrolling vertically in Home or Board.",
              )}
            </span>
          </div>
          <Select<NavigationGestures["boardKey"]>
            labelledBy="navigation-board-key"
            size="sm"
            align="end"
            options={[...modifierOptions, { value: "off", label: t("Off") }]}
            value={value.boardKey}
            onChange={(boardKey) => change({ boardKey })}
          />
        </div>
      </section>
    </>
  );
}
