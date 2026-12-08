import { store, stored } from "./storage";
import type { SearchResult, Snapshot } from "./types";

type RecentKind = "project" | "goal" | "task";
type RecentItem = { kind: RecentKind; id: string };

const storageKey = (databasePath: string) =>
  `trama.recentSearch.${databasePath}`;

function readRecent(key: string): RecentItem[] {
  try {
    const items: unknown = JSON.parse(stored(key) ?? "[]");
    return Array.isArray(items)
      ? items.filter(
          (item) =>
            item &&
            typeof item.id === "string" &&
            (item.kind === "project" ||
              item.kind === "goal" ||
              item.kind === "task"),
        )
      : [];
  } catch {
    return [];
  }
}

export function rememberSearchItem(
  databasePath: string,
  kind: RecentKind,
  id: string,
) {
  if (!id || id === "*") return;
  const key = storageKey(databasePath);
  const rest = readRecent(key).filter(
    (item) => item.kind !== kind || item.id !== id,
  );
  store(key, JSON.stringify([{ kind, id }, ...rest.slice(0, 11)]));
}

export function recentSearchResults(snapshot: Snapshot): SearchResult[] {
  const results: SearchResult[] = [];
  for (const { kind, id } of readRecent(storageKey(snapshot.databasePath))) {
    const items =
      kind === "project"
        ? snapshot.projects
        : kind === "goal"
          ? snapshot.goals
          : snapshot.tasks;
    const item = items.find((entry) => entry.id === id);
    if (!item) continue;
    results.push({
      kind,
      id,
      projectId: "projectId" in item ? item.projectId : item.id,
      taskId: null,
      title: "title" in item ? item.title : item.name,
      excerpt: "",
    });
    if (results.length === 3) break;
  }
  return results;
}
