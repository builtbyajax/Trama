// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { moveTask } from "../lib/api";
import type { Snapshot, Task } from "../lib/types";
import { task } from "../test/fixtures";
import { useBoardMoves } from "./useBoardMoves";

vi.mock("../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/api")>()),
  moveTask: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it.each([
  { status: "todo", message: "Couldn't reorder", expectedPosition: 3 },
  { status: "review", message: "Couldn't move", expectedPosition: 0 },
] as const)(
  "restores the original order after a rejected $status move",
  async ({ status, message, expectedPosition }) => {
    const original = task({ position: 2 });
    const neighbour = task({ id: "neighbour", position: 4 });
    const snapshot: Snapshot = {
      source: "database",
      databasePath: "/synthetic/workspace.sqlite",
      projects: [],
      tasks: [original, neighbour],
      categories: [],
      areas: [],
      documents: [],
      goals: [],
      agentProfiles: [],
    };
    let rejectMove!: (error: Error) => void;
    vi.mocked(moveTask).mockReturnValueOnce(
      new Promise<Task>((_, reject) => {
        rejectMove = reject;
      }),
    );
    const refresh = vi.fn(async () => {});
    const notify = vi.fn();
    const { result } = renderHook(() =>
      useBoardMoves(snapshot, refresh, notify),
    );
    let pending!: Promise<void>;
    act(() => {
      pending = result.current.move(original.id, status, null);
    });
    expect(result.current.data?.tasks[0]).toMatchObject({
      status,
      position: expectedPosition,
    });

    await act(async () => {
      rejectMove(new Error("Write rejected"));
      await pending;
    });
    expect(result.current.data?.tasks).toEqual([original, neighbour]);
    expect(result.current.landedId).toBeNull();
    expect(refresh).not.toHaveBeenCalled();
    expect(notify).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining(message),
      true,
    );
  },
);
