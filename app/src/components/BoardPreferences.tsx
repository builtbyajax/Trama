import { useState } from "react";
import type { CSSProperties } from "react";
import {
  boardColumnGap,
  boardColumnMin,
  boardColumnWidths,
  type BoardColumnWidth,
} from "../lib/boardWidth";
import { t } from "../lib/i18n";
import { statusTitle } from "../lib/types";
import { Icon, StatusIcon } from "./Icon";
import { Segmented } from "./Segmented";

const presets = [
  {
    value: "compact",
    label: t("Compact|column width"),
    description: t("Show more stages side by side."),
  },
  {
    value: "standard",
    label: t("Standard|column width"),
    description: t("Balance card width and the number of visible stages."),
  },
  {
    value: "wide",
    label: t("Wide|column width"),
    description: t("Give card titles more room."),
  },
] as const;

const windowWidths = ["1440", "1920", "2560"] as const;
const sample = [
  {
    status: "todo",
    label: statusTitle.todo,
    task: t("Investigate order search"),
  },
  {
    status: "inProgress",
    label: statusTitle.inProgress,
    task: t("Check keyboard navigation on the sign-in screen"),
  },
  {
    status: "review",
    label: statusTitle.review,
    task: t("Review layouts on narrow screens"),
  },
  {
    status: "review",
    label: t("Validation|board stage"),
    task: t("Check empty states"),
  },
  {
    status: "review",
    label: t("Approval|board stage"),
    task: t("Confirm the final design"),
  },
  {
    status: "done",
    label: t("Delivered|tasks"),
    task: t("Document the workflow"),
  },
] as const;

export function BoardPreferences({
  value,
  onChange,
}: {
  value: BoardColumnWidth;
  onChange: (width: BoardColumnWidth) => void;
}) {
  const [windowWidth, setWindowWidth] =
    useState<(typeof windowWidths)[number]>("1920");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { target, max } = boardColumnWidths[value];
  // The right island gap and both 24 px board insets are always present.
  const available = Number(windowWidth) - (sidebarOpen ? 232 : 8) - 8 - 2 * 24;
  const width = Math.max(
    boardColumnMin,
    Math.min(max, (available - boardColumnGap * (target - 1)) / target),
  );
  const fullyVisible = Math.min(
    sample.length,
    Math.floor((available + boardColumnGap) / (width + boardColumnGap) + 1e-9),
  );
  return (
    <section className="settings-group board-preferences">
      <div className="settings-list">
        <div className="settings-row board-width-setting">
          <div className="settings-text">
            <span id="board-column-width-title">{t("Column width")}</span>
            <span className="muted small">
              {presets.find((preset) => preset.value === value)?.description}
            </span>
          </div>
          <Segmented
            labelledBy="board-column-width-title"
            options={[...presets]}
            value={value}
            onChange={onChange}
          />
        </div>
        <div className="settings-row board-width-setting">
          <div className="settings-text">
            <span id="board-preview-window-width-title">
              {t("Preview window width")}
            </span>
            <span className="muted small">
              {t(
                "Simulate a window width to see how many columns fit on the board.",
              )}
            </span>
          </div>
          <Segmented
            labelledBy="board-preview-window-width-title"
            options={windowWidths.map((value) => ({
              value,
              label: `${value} px`,
            }))}
            value={windowWidth}
            onChange={setWindowWidth}
          />
        </div>
      </div>
      <div className="board-width-preview-head">
        <h2>{t("Board preview")}</h2>
        <button
          type="button"
          className={`chip-button${sidebarOpen ? " on" : ""}`}
          aria-pressed={sidebarOpen}
          onClick={() => setSidebarOpen((open) => !open)}
        >
          <Icon name="sidebar" size={13} />
          <span className="button-label">{t("Sidebar open")}</span>
        </button>
      </div>
      <div className="board-width-preview" aria-hidden="true">
        <div
          className="board-width-preview-sidebar"
          data-open={sidebarOpen}
          style={
            {
              "--sample-sidebar-width": `${(232 / Number(windowWidth)) * 100}%`,
            } as CSSProperties
          }
        >
          <div className="board-width-preview-sidebar-content">
            <span className="board-width-preview-sidebar-workspace" />
            <div className="board-width-preview-sidebar-group">
              <span />
              <span />
            </div>
            <div className="board-width-preview-sidebar-group">
              <span className="active" />
              <span />
              <span />
            </div>
          </div>
        </div>
        <div
          className="board-width-preview-lanes"
          style={
            {
              "--sample-lane-width": `${((width + boardColumnGap) / (available + boardColumnGap)) * 100}%`,
            } as CSSProperties
          }
        >
          {sample.map(({ status, label, task }) => (
            <div className="board-width-preview-lane" key={label}>
              <div>
                <StatusIcon status={status} size={12} />
                <span>{label}</span>
              </div>
              <p>{task}</p>
            </div>
          ))}
        </div>
      </div>
      <p className="muted small board-width-preview-caption" role="status">
        <span key={windowWidth}>
          {t("{0} of {1} columns fit in full · {2} px per column", [
            fullyVisible,
            sample.length,
            Math.round(width),
          ])}
        </span>
      </p>
    </section>
  );
}
