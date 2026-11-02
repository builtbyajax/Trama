import { describe, expect, it } from "vitest";
import { task } from "../test/fixtures";
import type { FlowStage } from "./types";
import { taskStage } from "./flow";
import { defaultCardFields, readCardFields } from "./taskCards";

const stages: FlowStage[] = [
  {
    id: "project:test",
    projectId: "project",
    name: "Tests",
    status: "inProgress",
    position: 0,
  },
  {
    id: "project:implement",
    projectId: "project",
    name: "Implementation",
    status: "inProgress",
    position: 1,
  },
  {
    id: "project:approve",
    projectId: "project",
    name: "Your approval",
    status: "review",
    position: 2,
  },
];

describe("shared board placement", () => {
  it("keeps unplaced tasks in their default stage after columns reorder", () => {
    expect(taskStage(task({ status: "inProgress" }), stages)?.id).toBe(
      "project:implement",
    );
    expect(
      taskStage(
        task({ status: "inProgress", flowStageId: "project:test" }),
        stages,
      )?.id,
    ).toBe("project:test");
    expect(
      taskStage(task({ status: "review", flowStageId: "project:test" }), stages)
        ?.id,
    ).toBe("project:approve");
    expect(
      taskStage(
        task({ status: "inProgress" }),
        stages.filter((s) => s.id !== "project:implement"),
      )?.id,
    ).toBe("project:test");
  });
  it("recovers malformed or older card preferences and preserves explicit choices", () => {
    expect(readCardFields("invalid")).toEqual(defaultCardFields);
    expect(readCardFields(null)).toEqual(defaultCardFields);
    expect(
      readCardFields(
        JSON.stringify({
          commit: true,
          owner: false,
          summary: "yes",
          unexpected: true,
        }),
      ),
    ).toEqual({ ...defaultCardFields, commit: true, owner: false });
  });
});
