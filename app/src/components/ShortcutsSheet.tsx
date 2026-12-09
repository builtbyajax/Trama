import { Fragment, useRef, useState } from "react";
import {
  ariaKeys,
  keycaps,
  shortcutGroups,
  shortcutLabel,
} from "../lib/shortcuts";
import { t } from "../lib/i18n";
import { ClearableSearchField } from "./ClearableSearchField";
import { Modal } from "./Modal";

const normalize = (value: string) =>
  value
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "");

/** Keyboard reference, opened with ⌘/ (Ctrl+/ on Windows) or from the Help menu. */
export function ShortcutsSheet({ onClose }: { onClose: () => void }) {
  const [section, setSection] = useState(0);
  const [query, setQuery] = useState("");
  const results = useRef<HTMLDivElement>(null);
  const terms = normalize(query.trim())
    .replace(/\s*\+\s*(?=\S)/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  const searching = terms.length > 0;
  const groups = searching
    ? shortcutGroups.flatMap((group) => {
        const items = group.items.filter(({ label, keys }) =>
          keys.some((combo) => {
            const target = normalize(
              [
                group.title,
                label,
                shortcutLabel(combo),
                keycaps(combo).join(" "),
                ariaKeys(combo).replaceAll("+", " "),
              ].join(" "),
            );
            return terms.every((term) => target.includes(term));
          }),
        );
        return items.length ? [{ ...group, items }] : [];
      })
    : shortcutGroups.slice(section, section + 1);
  const count = groups.reduce((total, group) => total + group.items.length, 0);

  function updateQuery(value: string) {
    setQuery(value);
    if (results.current) results.current.scrollTop = 0;
  }

  return (
    <Modal
      title={t("Keyboard shortcuts")}
      onClose={onClose}
      className="shortcuts-modal"
    >
      <div className="shortcuts-body">
        <div className="shortcut-rail">
          <ClearableSearchField
            className="search-field shortcut-search"
            label={t("Search shortcuts")}
            placeholder={t("Search shortcuts…")}
            value={query}
            onChange={updateQuery}
            focusOnOpen
          />
          <div
            className="shortcut-sections"
            role="group"
            aria-label={t("Shortcut sections")}
          >
            {shortcutGroups.map((group, index) => (
              <button
                key={group.title}
                type="button"
                aria-pressed={!searching && section === index}
                onClick={() => {
                  setSection(index);
                  updateQuery("");
                }}
              >
                <span className="button-label">{group.title}</span>
              </button>
            ))}
          </div>
        </div>
        <span className="sr-only" role="status">
          {searching &&
            (count === 1 ? t("1 result") : t("{0} results", [count]))}
        </span>
        <div
          className="shortcut-results scroll"
          ref={results}
          role="region"
          aria-label={
            searching ? t("Search results") : shortcutGroups[section].title
          }
          tabIndex={0}
        >
          {groups.map((group) => (
            <section key={group.title} className="shortcut-group">
              <h3>{group.title}</h3>
              <dl>
                {group.items.map((item) => (
                  <div key={item.label} className="shortcut-row">
                    <dt>{item.label}</dt>
                    <dd>
                      {item.keys.map((combo, index) => (
                        <Fragment key={combo.join(" ")}>
                          {index > 0 && (
                            <span className="shortcut-or">{t("or")}</span>
                          )}
                          <kbd className="shortcut-badge">
                            {shortcutLabel(combo)}
                          </kbd>
                        </Fragment>
                      ))}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
          {!count && (
            <p className="shortcut-empty">{t("No shortcuts found.")}</p>
          )}
        </div>
      </div>
    </Modal>
  );
}
