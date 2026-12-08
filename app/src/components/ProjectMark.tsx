import type { CSSProperties } from "react";
import type { Project } from "../lib/types";
import { Icon, type IconName } from "./Icon";
import { projectColor, projectHues } from "./Sidebar";
import { locale, t } from "../lib/i18n";

/** Glyphs a project can wear instead of its initial, in the order the editor offers them. */
export const projectIcons: { name: IconName; label: string }[] = [
  { name: "folder", label: t("Folder") },
  { name: "appWindow", label: t("Application") },
  { name: "globe", label: "Web" },
  { name: "mobile", label: t("Phone") },
  { name: "terminal", label: "Terminal" },
  { name: "code", label: t("Code") + " / API" },
  { name: "database", label: t("Data") },
  { name: "server", label: t("Server") },
  { name: "bot", label: t("Agents") },
  { name: "route", label: t("Automation") },
  { name: "layers", label: t("Layers") },
  { name: "package", label: t("Package") },
  { name: "briefcase", label: t("Work") },
  { name: "users", label: t("Team") },
  { name: "lightbulb", label: t("Idea") },
  { name: "flask", label: t("Experiment") },
  { name: "compass", label: t("Exploration") },
  { name: "book", label: t("Book") },
];
const known = new Set<string>(projectIcons.map((icon) => icon.name));

/** The first letter of a name, as the project's mark when it has no icon. */
export const initialOf = (name: string) =>
  [...name.trim()][0]?.toLocaleUpperCase(locale) ?? "?";

/** An uncolored workspace has a neutral tile, including in its appearance preview. */
export function WorkspaceMark({
  name,
  color,
  icon,
  large = false,
}: {
  name: string;
  color: number | null;
  icon: string | null;
  large?: boolean;
}) {
  return (
    <span
      className={`workspace-mark${color === null ? "" : " tinted"}`}
      style={
        color === null
          ? undefined
          : ({
              "--hue": projectHues[color % projectHues.length],
            } as CSSProperties)
      }
      aria-hidden="true"
    >
      {icon && known.has(icon) ? (
        <Icon name={icon as IconName} size={large ? 14 : 12} />
      ) : (
        initialOf(name)
      )}
    </span>
  );
}

/**
 * A project's mark: its icon, or its initial, on a tile tinted with its color. Replaces the bare
 * color dot wherever the project is named.
 */
export function ProjectMark({
  project,
  name = project?.name ?? "",
  icon = project?.icon ?? null,
  color = projectColor(project),
  size = "small",
}: {
  project?: Project;
  name?: string;
  icon?: string | null;
  color?: string;
  size?: "small" | "large";
}) {
  return (
    <span
      className={`project-mark ${size}`}
      style={{ "--hue": color } as CSSProperties}
      aria-hidden="true"
    >
      {icon && known.has(icon) ? (
        <Icon name={icon as IconName} size={size === "large" ? 14 : 12} />
      ) : (
        initialOf(name)
      )}
    </span>
  );
}
