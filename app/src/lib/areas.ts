import { byPosition, type Goal, type Task } from "./types";

const AREA_COLORS = [
  "#5fd0c8",
  "#f0a070",
  "#e7c46a",
  "#ee8fbf",
  "#8fd18a",
  "#a7b4c8",
  "#c9cf7f",
  "#f2c38a",
];

const sameArea = (a: string, b: string) =>
  a.localeCompare(b, undefined, { sensitivity: "accent" }) === 0;

/** The goal's areas in the order the person gave, then the others, the busiest first. */
export function orderAreas(goal: Pick<Goal, "areaOrder">, tasks: Task[]) {
  const groups = new Map<string | null, Task[]>();
  for (const task of tasks) {
    const name = task.area ?? null;
    const key = [...groups.keys()].find(
      (k) => k !== null && name !== null && sameArea(k, name),
    );
    const list = groups.get(key === undefined ? name : key) ?? [];
    list.push(task);
    groups.set(key === undefined ? name : key, list);
  }
  const named = [...groups.keys()].filter((k): k is string => k !== null);
  const rank = (name: string) => {
    const i = goal.areaOrder.findIndex((o) => sameArea(o, name));
    return i < 0 ? Infinity : i;
  };
  named.sort(
    (a, b) =>
      rank(a) - rank(b) ||
      groups.get(b)!.length - groups.get(a)!.length ||
      a.localeCompare(b),
  );
  const order: (string | null)[] = groups.has(null) ? [...named, null] : named;
  return order.map((name) => ({ name, tasks: groups.get(name)! }));
}

export function areaColor(name: string | null, allNames: string[]) {
  const names = [...new Set(allNames.map((name) => name.toLowerCase()))].sort();
  return name === null
    ? "var(--ink-off)"
    : AREA_COLORS[
        Math.max(0, names.indexOf(name.toLowerCase())) % AREA_COLORS.length
      ];
}

export function areaGroups(tasks: Task[], goal?: Goal | null) {
  const groups = orderAreas(goal ?? { areaOrder: [] }, tasks);
  if (!goal)
    groups.sort((a, b) =>
      a.name === null ? 1 : b.name === null ? -1 : a.name.localeCompare(b.name),
    );
  return groups.map((group) => ({
    ...group,
    tasks: [...group.tasks].sort(byPosition),
  }));
}
