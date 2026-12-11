import { useLayoutEffect, useRef, useState } from "react";
import {
  CardFieldsContext,
  cardFieldLabels,
  cardPresets,
  type CardFields,
} from "../lib/taskCards";
import { t } from "../lib/i18n";
import type { Task } from "../lib/types";
import { Icon, type IconName } from "./Icon";
import { Segmented } from "./Segmented";
import { GoalNamesContext, TaskCardContent } from "./TaskCard";

const groups: {
  title: "Identification" | "Development" | "Context and delivery";
  fields: (keyof CardFields)[];
}[] = [
  { title: "Identification", fields: ["owner", "category", "area", "goal"] },
  { title: "Development", fields: ["branch", "pullRequest", "commit"] },
  {
    title: "Context and delivery",
    fields: ["checklist", "updated", "documents", "summary"],
  },
];
const icons: Record<keyof CardFields, IconName> = {
  owner: "bot",
  category: "layoutGrid",
  area: "layers",
  goal: "target",
  branch: "branch",
  pullRequest: "pullRequest",
  commit: "commit",
  checklist: "todo",
  updated: "refresh",
  documents: "file",
  summary: "outline",
};

const previewGoalNames = new Map([["preview-goal", "v0.9"]]);

const previewFieldSelector =
  "[data-card-field], .card-meta > .glyph, .card-meta-separator";

// Reversing playback also mirrors easing. Match that curve on exit.
function animatePreviewFields(
  card: HTMLElement,
  changedFields: HTMLElement[],
  entering: boolean,
) {
  const timing: KeyframeAnimationOptions = {
    duration: 280,
    easing: entering
      ? "cubic-bezier(0.2, 0.8, 0.2, 1)"
      : "cubic-bezier(0.8, 0, 0.8, 0.2)",
    fill: "both",
    direction: entering ? "reverse" : "normal",
  };
  const collapsing = Array.from(card.children).filter(
    (row): row is HTMLElement => {
      if (!(row instanceof HTMLElement)) return false;
      if (changedFields.includes(row)) return true;
      if (!row.matches(".card-fields, .card-meta")) return false;
      const members = Array.from(row.querySelectorAll(previewFieldSelector));
      return (
        members.length > 0 &&
        members.every((member) => changedFields.includes(member as HTMLElement))
      );
    },
  );
  const fades = changedFields.map((element) =>
    element.animate(
      [
        {
          opacity: getComputedStyle(element).opacity,
          clipPath: "inset(0 0 0 0)",
        },
        {
          opacity: 0,
          clipPath: "inset(0 10% 18% 0)",
        },
      ],
      timing,
    ),
  );
  const fullWidthFields = changedFields.filter(
    (field) =>
      field.parentElement?.matches(".card-fields") &&
      !collapsing.includes(field.parentElement) &&
      getComputedStyle(field).flexBasis === "100%",
  );
  const collapses = [...collapsing, ...fullWidthFields].map((row) =>
    row.animate(
      [
        {
          height: `${row.getBoundingClientRect().height}px`,
          marginBottom: "0px",
          overflow: "hidden",
        },
        {
          height: "0px",
          marginBottom: `-${getComputedStyle(row.parentElement!).rowGap}`,
          overflow: "hidden",
        },
      ],
      timing,
    ),
  );
  const horizontal = changedFields.flatMap((field) => {
    const row = field.parentElement;
    if (
      !row?.matches(".card-fields, .card-meta, .card-owner") ||
      collapsing.some((element) => element.contains(field))
    )
      return [];
    const bounds = field.getBoundingClientRect();
    const next = Array.from(row.children)
      .slice(Array.from(row.children).indexOf(field) + 1)
      .find((item) => !changedFields.includes(item as HTMLElement));
    if (!next || !bounds.width) return [];
    const nextBounds = next.getBoundingClientRect();
    if (nextBounds.top >= bounds.bottom || nextBounds.bottom <= bounds.top)
      return [];
    const { width, marginLeft, marginRight } = getComputedStyle(field);
    const gap = parseFloat(getComputedStyle(row).columnGap) || 0;
    return [{ field, width, marginLeft, marginRight, gap }];
  });
  const slides = horizontal.map(
    ({ field, width, marginLeft, marginRight, gap }) =>
      field.animate(
        [
          {
            flexBasis: width,
            maxWidth: width,
            marginRight,
            minWidth: "0px",
            overflow: "hidden",
          },
          {
            flexBasis: "0px",
            maxWidth: "0px",
            marginRight: `${-(gap + parseFloat(marginLeft))}px`,
            minWidth: "0px",
            overflow: "hidden",
          },
        ],
        timing,
      ),
  );
  return [...fades, ...collapses, ...slides];
}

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
    goalId: "preview-goal",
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
  const preview = useRef<HTMLDivElement>(null);
  const beforeEntry = useRef<Set<HTMLElement> | null>(null);
  const [shownFields, setShownFields] = useState(fields);
  useLayoutEffect(() => {
    const card = preview.current;
    if (!card || fields === shownFields) return;
    const reduceMotion = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const leaving = Array.from(
      card.querySelectorAll<HTMLElement>("[data-card-field]"),
    ).filter(
      (element) => !fields[element.dataset.cardField as keyof CardFields],
    );
    if (!fields.owner) {
      const glyph = card.querySelector<HTMLElement>(".card-meta > .glyph");
      if (glyph) leaving.push(glyph);
    }
    if (!fields.owner || !fields.updated) {
      const separator = card.querySelector<HTMLElement>(".card-meta-separator");
      if (separator) leaving.push(separator);
    }
    const showNext = (next: CardFields = fields) => {
      if (!reduceMotion && typeof card.animate === "function")
        beforeEntry.current = new Set(
          card.querySelectorAll<HTMLElement>(previewFieldSelector),
        );
      setShownFields(next);
    };
    if (reduceMotion || !card.animate || leaving.length === 0) {
      showNext();
      return;
    }
    const added = (Object.keys(fields) as (keyof CardFields)[]).filter(
      (field) => fields[field] && !shownFields[field],
    );
    if (added.length) {
      // Render incoming fields before starting the exit so both can animate in one pass.
      const together = { ...shownFields };
      for (const field of added) together[field] = true;
      showNext(together);
      return;
    }
    const animations = animatePreviewFields(card, leaving, false);
    let cancelled = false;
    void Promise.allSettled(
      animations.map((animation) => animation.finished),
    ).then(() => {
      if (cancelled) return;
      showNext();
    });
    return () => {
      cancelled = true;
      animations.forEach((animation) => animation.cancel());
    };
  }, [fields, shownFields]);

  useLayoutEffect(() => {
    const card = preview.current;
    const before = beforeEntry.current;
    beforeEntry.current = null;
    if (!card || !before) return;
    const entering = Array.from(
      card.querySelectorAll<HTMLElement>(previewFieldSelector),
    ).filter((field) => !before.has(field));
    const animations = animatePreviewFields(card, entering, true);
    const cancel = () => animations.forEach((animation) => animation.cancel());
    void Promise.allSettled(
      animations.map((animation) => animation.finished),
    ).then(cancel);
    return cancel;
  }, [shownFields]);
  const preset = (
    Object.keys(cardPresets) as (keyof typeof cardPresets)[]
  ).find((key) =>
    (Object.keys(fields) as (keyof CardFields)[]).every(
      (field) => fields[field] === cardPresets[key][field],
    ),
  );
  return (
    <div className="card-preferences">
      <Segmented<keyof typeof cardPresets | "custom">
        className="card-preset-pills"
        label={t("Card presets")}
        value={preset ?? "custom"}
        onChange={(key) => {
          if (key !== "custom") onChange({ ...cardPresets[key] });
        }}
        options={[
          { value: "compact", label: t("Essential") },
          { value: "progress", label: t("Progress") },
          { value: "delivery", label: t("Delivery") },
        ]}
      />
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
          <GoalNamesContext.Provider value={previewGoalNames}>
            <div className="card-preview-slot">
              <CardFieldsContext.Provider value={shownFields}>
                <div className="card card-preview-visible" ref={preview}>
                  <TaskCardContent task={example} />
                </div>
              </CardFieldsContext.Provider>
            </div>
          </GoalNamesContext.Provider>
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
