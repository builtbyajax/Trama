// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { searchWorkspace } from "../lib/api";
import type { WorkspaceSearch } from "../lib/types";
import { project } from "../test/fixtures";
import { SearchPanel } from "./SearchPanel";

vi.mock("../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/api")>()),
  searchWorkspace: vi.fn(),
}));

beforeEach(() => {
  vi.useFakeTimers();
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
  };
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
  vi.useRealTimers();
});

it("retries the same query and replaces the error with the empty result", async () => {
  vi.mocked(searchWorkspace)
    .mockRejectedValueOnce(new Error("Unavailable"))
    .mockResolvedValueOnce({ results: [], notesUnavailable: false });
  render(
    <SearchPanel
      projects={[]}
      recent={[]}
      onClose={vi.fn()}
      onOpen={vi.fn()}
    />,
  );
  const input = screen.getByRole("combobox");
  fireEvent.change(input, { target: { value: "example" } });
  await act(() => vi.runOnlyPendingTimersAsync());
  expect(screen.getByRole("alert")).toHaveTextContent(
    "Couldn't complete the search",
  );

  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  expect(input).toHaveFocus();
  expect(input).toHaveValue("example");
  await act(() => vi.runOnlyPendingTimersAsync());
  expect(vi.mocked(searchWorkspace).mock.calls).toEqual([
    ["example"],
    ["example"],
  ]);
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.getByRole("status")).toHaveTextContent("No results");
});

it("keeps current partial matches selectable when an older search fails late", async () => {
  let rejectOlder!: (error: Error) => void;
  const match = {
    kind: "project",
    id: "project",
    projectId: "project",
    taskId: null,
    title: "Example",
    excerpt: "",
  } as const;
  vi.mocked(searchWorkspace)
    .mockReturnValueOnce(
      new Promise<WorkspaceSearch>((_, reject) => {
        rejectOlder = reject;
      }),
    )
    .mockResolvedValueOnce({ results: [match], notesUnavailable: true });
  const open = vi.fn();
  render(
    <SearchPanel
      projects={[project()]}
      recent={[]}
      onClose={vi.fn()}
      onOpen={open}
    />,
  );
  const input = screen.getByRole("combobox");
  fireEvent.change(input, { target: { value: "older" } });
  await act(() => vi.runOnlyPendingTimersAsync());
  fireEvent.change(input, { target: { value: "example" } });
  await act(() => vi.runOnlyPendingTimersAsync());
  await act(async () => rejectOlder(new Error("Late failure")));

  expect(screen.queryByRole("alert")).toBeNull();
  expect(
    screen.getByText("Some notes folders were left out of the search."),
  ).toBeVisible();
  expect(screen.getByRole("option")).toHaveTextContent("Example");
  fireEvent.keyDown(input, { key: "Enter" });
  expect(open).toHaveBeenCalledExactlyOnceWith(match, "example");
});
