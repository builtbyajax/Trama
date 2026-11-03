import { areaColor, areaGroups } from "./areas";
import { describe, it, expect } from "vitest";
import { task, project, commit, pr, snapshot } from "../test/fixtures";
import { isSettled, SETTLE_AFTER } from "./settled";
import { goalProgress, type Goal, type TaskEvent } from "./types";
import { weave, holding, rank, DAY, weekDays, rhythm } from "./handoffs";
import { pairLines, changedRange, splitPath, totals } from "./diff";
import { matchesCommit, matchesPullRequest } from "./delivery";
import { commitGraph } from "./graph";
import { reach, buildFronts } from "./fronts";
import { overviewGoals, openOverviewGoals } from "./versions";
import { orderAreas } from "./areas";
import { defaultFilter, matchesFilter, activeFilters } from "./filters";
import { laneSections, isStalled, STALLED } from "./lanes";
import type { FlowStage } from "./types";

describe("board lifecycle", () => {
  it("settles only eligible done tasks and waits for known branch state", () => {
    const now = 100 + SETTLE_AFTER;
    const done = task({ status: "done" });
    expect(isSettled(done, project(), null, now - 1)).toBe(false);
    expect(isSettled(done, project(), null, now)).toBe(true);
    const branched = { ...done, repositoryBranch: "feat/example" };
    expect(isSettled(branched, project(), null, now)).toBe(false);
    expect(isSettled(branched, project(), ["feat/example"], now)).toBe(false);
    expect(isSettled(branched, project(), [], now)).toBe(true);
    expect(isSettled(task({ status: "todo" }), project(), [], now)).toBe(false);
    expect(
      isSettled(branched, project({ repositoryPath: null }), null, now),
    ).toBe(true);
  });
  it("counts the backlog but not unrelated goals in progress", () => {
    const goal: Goal = {
      id: "goal",
      projectId: "project",
      name: "Goal",
      description: "",
      targetDate: null,
      version: null,
      position: 0,
      completedAt: null,
      createdAt: 1,
      areaOrder: [],
    };
    expect(
      goalProgress(goal, [
        task({ goalId: "goal", status: "done" }),
        task({ goalId: "goal" }),
        task({ goalId: "goal", status: "backlog" }),
        task({ goalId: "other", status: "done" }),
      ]),
    ).toEqual({ total: 3, done: 1 });
  });
  it("reconstructs queue, work, review and completion at fixed timestamps", () => {
    const event = (value: string, createdAt: number): TaskEvent => ({
      id: value,
      taskId: "task",
      kind: "status",
      actor: "agent",
      value,
      createdAt,
      agentProfileId: null,
    });
    const events = [
      event("inProgress", 200),
      event("review", 400),
      event("done", 500),
    ];
    const thread = weave(task({ status: "done", updatedAt: 500 }), events);
    expect(thread.segments).toEqual([
      { holder: "agent", phase: "queue", from: 100, to: 200 },
      { holder: "agent", phase: "work", from: 200, to: 400 },
      { holder: "user", phase: "wait", from: 400, to: 500 },
    ]);
    expect(thread.doneAt).toBe(500);
    expect(thread.current).toBeNull();
    expect(rank(thread)[0]).toBe(4);
    const waiting = weave(task({ status: "review" }), events.slice(0, 2));
    expect(holding(waiting, 400 + DAY + 1).tone).toBe("late");
    expect(rank(waiting)[0]).toBe(0);
    const days = weekDays(1700000000);
    expect(days).toHaveLength(7);
    expect(days.every((d, i) => i === 0 || d > days[i - 1])).toBe(true);
    expect(
      rhythm(
        [thread],
        [0, DAY, 2 * DAY, 3 * DAY, 4 * DAY, 5 * DAY, 6 * DAY],
        7 * DAY,
      ),
    ).toMatchObject({
      agent: 200,
      review: 100,
      delivered: 1,
      returned: 0,
      lastReturned: null,
    });
  });
});

describe("Git presentation", () => {
  it("aligns replacement lines and retains Unicode character boundaries", () => {
    const line = (kind: "addition" | "deletion" | "context", text: string) => ({
      kind,
      text,
      oldNumber: null,
      newNumber: null,
      missingNewline: false,
    });
    const old = line("deletion", "old"),
      next = line("addition", "new"),
      extra = line("addition", "extra"),
      context = line("context", "same");
    expect(pairLines([old, next, extra, context])).toEqual([
      { left: old, right: next },
      { left: null, right: extra },
      { left: context, right: context },
    ]);
    expect(changedRange("a😀z", "a😎z")).toEqual({
      before: "a",
      changed: "😀",
      after: "z",
    });
    expect(changedRange("same", "same").changed).toBe("");
    expect(splitPath("a/b.ts")).toEqual({ folder: "a/", name: "b.ts" });
    expect(splitPath("README")).toEqual({ folder: "", name: "README" });
    expect(totals([])).toEqual({ additions: 0, deletions: 0 });
  });
  it("matches recorded delivery references without matching sibling branches", () => {
    expect(matchesCommit(task({ commitHash: "ABC" }), commit("abcdef"))).toBe(
      true,
    );
    expect(
      matchesCommit(
        task({ repositoryBranch: "feat/example" }),
        commit("a", [], ["origin/feat/example"]),
      ),
    ).toBe(true);
    expect(
      matchesCommit(
        task({ repositoryBranch: "feat/example" }),
        commit("a", [], ["feat/examples"]),
      ),
    ).toBe(false);
    expect(matchesPullRequest(task({ pullRequestNumber: 1 }), pr())).toBe(true);
    expect(matchesPullRequest(task(), pr())).toBe(false);
  });
  it("draws merges and linear history without mutating commits", () => {
    const commits = [
      commit("merge", ["a", "b"]),
      commit("a", ["root"]),
      commit("b", ["root"]),
      commit("root"),
    ];
    const before = structuredClone(commits);
    const graph = commitGraph(commits);
    expect(graph).toHaveLength(4);
    expect(graph[0].outgoing).toHaveLength(2);
    expect(graph[0].laneCount).toBe(2);
    expect(graph.at(-1)?.outgoing).toEqual([]);
    expect(commits).toEqual(before);
    expect(
      commitGraph([commit("a", ["b"]), commit("b")]).every(
        (r) => r.laneCount === 1,
      ),
    ).toBe(true);
  });
  it("resolves reachable ancestors and task branches independently from main", () => {
    const branch = (name: string, commitId: string) => ({
      name,
      commitId,
      upstream: null,
      aheadOfMain: null,
      behindMain: null,
    });
    const data = snapshot({
      commits: [
        commit("feature", ["base"], ["origin/feat/example"]),
        commit("base", [], ["main"]),
      ],
      branches: [branch("main", "base"), branch("feat/example", "feature")],
    });
    const reachable = reach(data);
    expect([...reachable.inMain]).toEqual(["base"]);
    expect([...reachable.pushed].sort()).toEqual(["base", "feature"]);
    const fronts = buildFronts(data, [pr()], project(), [
      task({ repositoryBranch: "feat/example" }),
    ]);
    const linked = fronts.groups.flatMap((g) => g.fronts).find((f) => f.task);
    expect(linked).toMatchObject({
      branch: "feat/example",
      inMain: false,
      gone: false,
      ahead: 1,
    });
    expect(linked?.commits.map((c) => c.id)).toEqual(["feature"]);
    expect(linked?.pr?.number).toBe(1);
    expect(fronts.taskOf.get("feature")?.id).toBe("task");
  });
});

describe("version and area ordering", () => {
  const goal = (
    id: string,
    version: string | null,
    patch: Partial<Goal> = {},
  ): Goal => ({
    id,
    projectId: "p",
    name: id,
    description: "",
    targetDate: null,
    version,
    position: 0,
    completedAt: null,
    createdAt: 0,
    areaOrder: [],
    ...patch,
  });

  it("orders goals by numeric version and keeps unversioned goals last", () => {
    expect(
      overviewGoals([
        goal("site", null),
        goal("b", "0.4.1"),
        goal("a", "0.3.0"),
        goal("c", "0.4.0"),
      ]).map((goal) => goal.id),
    ).toEqual(["a", "c", "b", "site"]);
    expect(
      openOverviewGoals([
        goal("done", "0.2", { completedAt: 1 }),
        goal("open", "0.1"),
      ]).map((goal) => goal.id),
    ).toEqual(["open"]);
  });

  it("puts the person's area order first, the rest by size, and tasks without an area last", () => {
    const g = goal("g", "1.0", { areaOrder: ["sidebar"] });
    const tasks = [
      task({ id: "1", goalId: "g", area: "Board" }),
      task({ id: "2", goalId: "g", area: "board" }),
      task({ id: "3", goalId: "g", area: null }),
      task({ id: "4", goalId: "g", area: "Sidebar" }),
      task({ id: "5", goalId: "g", area: "Agents" }),
    ];
    expect(orderAreas(g, tasks).map((a) => [a.name, a.tasks.length])).toEqual([
      ["Sidebar", 1],
      ["Board", 2],
      ["Agents", 1],
      [null, 1],
    ]);
  });
});

describe("board area groups", () => {
  it("orders project areas alphabetically with unassigned tasks last and preserves manual card order", () => {
    const groups = areaGroups([
      task({ id: "b", area: "Sidebar", position: 2 }),
      task({ id: "a", area: "Agents", position: 1 }),
      task({ id: "c", area: null }),
      task({ id: "d", area: "Sidebar", position: 0 }),
    ]);
    expect(groups.map((group) => group.name)).toEqual([
      "Agents",
      "Sidebar",
      null,
    ]);
    expect(groups[1].tasks.map((task) => task.id)).toEqual(["d", "b"]);
  });
  it("keeps area colors stable across input order and case", () => {
    expect(areaColor("Sidebar", ["Sidebar", "Agents"])).toBe(
      areaColor("SIDEBAR", ["agents", "sidebar", "Sidebar"]),
    );
    expect(areaColor(null, ["Sidebar"])).toBe("var(--ink-off)");
  });
});

describe("filter bar and board lanes", () => {
  const stage = (
    key: string,
    status: FlowStage["status"],
    position: number,
  ) => ({
    id: `project:${key}`,
    projectId: "project",
    name: key,
    status,
    position,
  });
  const stages = [
    stage("define", "backlog", 0),
    stage("ready", "todo", 1),
    stage("implement", "inProgress", 2),
    stage("test", "inProgress", 3),
  ];
  it("keeps a task only when every filled list matches one of its values", () => {
    const sidebar = task({
      area: "Sidebar",
      assignee: "user",
      category: "Bug",
    });
    const none = new Map();
    expect(matchesFilter(sidebar, defaultFilter, stages, none)).toBe(true);
    const by = (patch: Partial<typeof defaultFilter>) => ({
      ...defaultFilter,
      ...patch,
    });
    expect(
      matchesFilter(sidebar, by({ areas: ["sidebar"] }), stages, none),
    ).toBe(true);
    expect(
      matchesFilter(sidebar, by({ areas: ["Agents"] }), stages, none),
    ).toBe(false);
    expect(matchesFilter(sidebar, by({ who: ["agent:*"] }), stages, none)).toBe(
      false,
    );
    expect(
      matchesFilter(sidebar, by({ who: ["agent:*", "user"] }), stages, none),
    ).toBe(true);
    expect(
      matchesFilter(sidebar, by({ stages: ["project:ready"] }), stages, none),
    ).toBe(true);
    expect(
      matchesFilter(sidebar, by({ stages: ["project:test"] }), stages, none),
    ).toBe(false);
    expect(
      matchesFilter(task({ area: null }), by({ areas: [""] }), stages, none),
    ).toBe(true);
    expect(activeFilters(by({ areas: ["a", "b"], who: ["user"] }))).toBe(3);
  });
  it("filters tasks in a status without a configured stage", () => {
    const backlog = task({ status: "backlog", flowStageId: null });
    const withoutBacklog = stages.filter((stage) => stage.status !== "backlog");
    const filter = { ...defaultFilter, stages: ["status:backlog"] };
    expect(matchesFilter(backlog, filter, withoutBacklog, new Map())).toBe(
      true,
    );
    expect(
      matchesFilter(
        task({ status: "todo" }),
        filter,
        withoutBacklog,
        new Map(),
      ),
    ).toBe(false);
  });
  it("cuts a lane into its stages in manual order and flags a day without a move", () => {
    const early = task({
      id: "a",
      status: "inProgress",
      flowStageId: "project:test",
      position: 2,
    });
    const late = task({
      id: "b",
      status: "inProgress",
      flowStageId: "project:implement",
      position: 1,
    });
    const loose = task({ id: "c", status: "inProgress", position: 0 });
    const sections = laneSections(["inProgress"], stages, [early, late, loose]);
    expect(sections.map((s) => [s.id, s.tasks.map((x) => x.id)])).toEqual([
      ["project:implement", ["c", "b"]],
      ["project:test", ["a"]],
    ]);
    // A status without stages shows only while it holds tasks.
    expect(laneSections(["review"], stages, [])).toEqual([]);
    expect(
      laneSections(["review"], stages, [
        task({ id: "d", status: "review" }),
      ]).map((s) => [s.id, s.tasks.map((x) => x.id)]),
    ).toEqual([["status:review", ["d"]]]);
    expect(isStalled(task({ updatedAt: 0 }), STALLED + 1)).toBe(true);
    expect(isStalled(task({ updatedAt: 0 }), STALLED)).toBe(false);
    expect(isStalled(task({ status: "done", updatedAt: 0 }), STALLED * 9)).toBe(
      false,
    );
  });
});
