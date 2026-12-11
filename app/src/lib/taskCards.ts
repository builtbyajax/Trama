import { createContext } from "react";
import { t } from "./i18n";

export const cardFieldLabels = {
  owner: t("Owner"),
  category: t("Category"),
  area: t("Area"),
  goal: t("Goal"),
  branch: t("Branch"),
  pullRequest: t("Pull request"),
  commit: t("Commit"),
  checklist: t("Checklist"),
  updated: t("Last activity"),
  documents: t("Attached notes"),
  summary: t("Delivery summary"),
};
export type CardFields = Record<keyof typeof cardFieldLabels, boolean>;
export const defaultCardFields: CardFields = {
  owner: true,
  category: false,
  area: false,
  goal: false,
  branch: false,
  pullRequest: false,
  commit: false,
  checklist: false,
  updated: true,
  documents: false,
  summary: false,
};
export const cardPresets = {
  compact: defaultCardFields,
  progress: {
    ...defaultCardFields,
    area: true,
    goal: true,
    checklist: true,
  },
  delivery: {
    ...defaultCardFields,
    pullRequest: true,
    commit: true,
    documents: true,
    summary: true,
  },
};
export function readCardFields(saved: string | null): CardFields {
  try {
    const value: unknown = JSON.parse(saved ?? "null");
    if (!value || typeof value !== "object") return { ...defaultCardFields };
    return Object.fromEntries(
      Object.entries(defaultCardFields).map(([key, fallback]) => [
        key,
        typeof (value as Record<string, unknown>)[key] === "boolean"
          ? (value as CardFields)[key as keyof CardFields]
          : fallback,
      ]),
    ) as CardFields;
  } catch {
    return { ...defaultCardFields };
  }
}
export const CardFieldsContext = createContext<CardFields>(defaultCardFields);
