// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { writeDocument } from "../../lib/api";
import { useNoteFile } from "./useNoteFile";

vi.mock("../../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/api")>()),
  writeDocument: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it("keeps the draft after a write failure and retries with the original version", async () => {
  const original = {
    path: "note.md",
    text: "Saved",
    version: "v1",
    modified: 1,
  };
  const saved = { ...original, text: "Draft", version: "v2", modified: 2 };
  vi.mocked(writeDocument)
    .mockRejectedValueOnce(new Error("Write failed"))
    .mockResolvedValueOnce(saved);
  const { result } = renderHook(() => useNoteFile("project"));
  act(() => {
    result.current.setFile(original);
    result.current.setPath(original.path);
    result.current.change("Draft");
  });
  await act(async () => {
    expect(await result.current.flush()).toBe(false);
  });
  expect(result.current.save).toBe("error");
  expect(result.current.file).toEqual(original);
  expect(result.current.draft).toBe("Draft");

  await act(async () => {
    expect(await result.current.flush()).toBe(true);
  });
  expect(vi.mocked(writeDocument).mock.calls).toEqual([
    ["project", "note.md", "Draft", "v1"],
    ["project", "note.md", "Draft", "v1"],
  ]);
  expect(result.current.save).toBe("saved");
  expect(result.current.draft).toBeNull();
  expect(result.current.file).toEqual(saved);
});
