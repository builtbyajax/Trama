import { useState } from "react";
import {
  CardFieldsContext,
  cardFieldLabels,
  cardPresets,
  type CardFields,
} from "../lib/taskCards";
import { t } from "../lib/i18n";
import type { Task } from "../lib/types";
import { Icon, type IconName } from "./Icon";
import { TaskCardContent } from "./TaskCard";

const groups: {
  title: "Identification" | "Development" | "Context and delivery";
  fields: (keyof CardFields)[];
}[] = [
  { title: "Identification", fields: ["owner", "category"] },
  { title: "Development", fields: ["branch", "pullRequest", "commit"] },
  {
    title: "Context and delivery",
    fields: ["checklist", "updated", "documents", "summary"],
  },
];
const icons: Record<keyof CardFields, IconName> = {
  owner: "bot",
  category: "layoutGrid",
  branch: "branch",
  pullRequest: "pullRequest",
  commit: "commit",
  checklist: "todo",
  updated: "refresh",
  documents: "file",
  summary: "outline",
};

export function CardPreferences({
  fields,
  onChange,
}: {
  fields: CardFields;
  onChange: (fields: CardFields) => void;
}) {
  const [example] = useState<Task>(() => ({
    id: "card-preview",
    projectId: "card-preview",
    goalId: null,
    title: t("Preserve the goal when resuming a session"),
    details: "",
    category: "Feature",
    assignee: "agent",
    agentProfileId: null,
    status: "review",
    area: t("Navigation"),
    agentSummary: t(
      "State restored. Tests passed. Check resuming with a removed session.",
    ),
    repositoryBranch: "feat/resume-session",
    commitHash: "a31bc82f",
    pullRequestUrl: null,
    pullRequestNumber: 42,
    position: 0,
    createdAt: Date.now() / 1000 - 720,
    updatedAt: Date.now() / 1000 - 720,
    archivedAt: null,
    checksTotal: 5,
    checksDone: 3,
    messageCount: 0,
    documentCount: 2,
  }));
  return (
    <div className="card-preferences">
      <div
        className="card-preset-pills"
        role="group"
        aria-label={t("Card presets")}
      >
        {(Object.keys(cardPresets) as (keyof typeof cardPresets)[]).map(
          (key) => (
            <button
              type="button"
              key={key}
              aria-pressed={(Object.keys(fields) as (keyof CardFields)[]).every(
                (field) => fields[field] === cardPresets[key][field],
              )}
              onClick={() => onChange({ ...cardPresets[key] })}
            >
              {key === "compact"
                ? t("Compact")
                : key === "development"
                  ? t("Development")
                  : t("Review")}
            </button>
          ),
        )}
      </div>
      <div className="card-fields-layout">
        <div className="card-field-groups">
          {groups.map((group) => (
            <section className="card-field-group" key={group.title}>
              <h2>{t(group.title)}</h2>
              {group.fields.map((key) => (
                <label className="card-field-toggle" key={key}>
                  <Icon name={icons[key]} size={15} />
                  <span>{cardFieldLabels[key]}</span>
                  <input
                    type="checkbox"
                    role="switch"
                    checked={fields[key]}
                    onChange={(event) =>
                      onChange({ ...fields, [key]: event.target.checked })
                    }
                  />
                </label>
              ))}
            </section>
          ))}
        </div>
        <aside className="card-fields-preview" aria-label={t("Card preview")}>
          <h2>{t("Card preview")}</h2>
          <CardFieldsContext.Provider value={fields}>
            <div className="card">
              <TaskCardContent task={example} />
            </div>
          </CardFieldsContext.Provider>
          <p className="muted small">
            {t(
              "The title is always visible. Empty fields take no space. Agent activity stays visible while working.",
            )}
          </p>
        </aside>
      </div>
    </div>
  );
}
