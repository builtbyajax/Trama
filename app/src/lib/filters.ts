import { taskProfile } from "./agents";
import { taskStage } from "./flow";
import type { AgentProfile, FlowStage, Task } from "./types";

/**
 * The one filter of the project's board, list and flow. Every list is empty when it doesn't
 * filter. `areas` holds "" for the tasks without one, `who` holds "user", "agent:" for any agent
 * without a profile, "agent:*" for every agent and "agent:" followed by a profile id. `goal` is
 * "*" for every task, "" for those without a goal, or the id of the goal the board is open on.
 */
export type BoardFilter = {
  areas: string[];
  who: string[];
  stages: string[];
  categories: string[];
  goal: string;
};

export const defaultFilter: BoardFilter = {
  areas: [],
  who: [],
  stages: [],
  categories: [],
  goal: "*",
};

export type FilterKey = "areas" | "who" | "stages" | "categories";
export const filterKeys: FilterKey[] = ["areas", "who", "stages", "categories"];

/** How many of the filters (not the goal) are in force, one for each value. */
export const activeFilters = (filter: BoardFilter) =>
  filterKeys.reduce((count, key) => count + filter[key].length, 0);

const lower = (value: string) => value.toLowerCase();

/** A task passes when it matches one value of every list that isn't empty. */
export function matchesFilter(
  task: Task,
  filter: BoardFilter,
  stages: FlowStage[],
  profiles: Map<string, AgentProfile>,
) {
  if (
    filter.areas.length &&
    !filter.areas.some((area) => lower(area) === lower(task.area ?? ""))
  )
    return false;
  if (
    filter.categories.length &&
    !filter.categories.some((name) => lower(name) === lower(task.category))
  )
    return false;
  if (filter.stages.length) {
    const stage = taskStage(task, stages);
    if (!filter.stages.includes(stage?.id ?? `status:${task.status}`))
      return false;
  }
  if (filter.who.length) {
    const profile = taskProfile(task, profiles);
    const passes = filter.who.some((who) =>
      who === "user"
        ? task.assignee === "user"
        : who === "agent:*"
          ? task.assignee === "agent"
          : task.assignee === "agent" &&
            (task.agentProfileId ?? "") === who.slice(6) &&
            (who === "agent:" || profile !== undefined),
    );
    if (!passes) return false;
  }
  return true;
}
