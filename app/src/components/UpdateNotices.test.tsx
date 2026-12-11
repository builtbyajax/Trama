// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { UpdateNotices } from "./UpdateNotices";
import { NoticeHostContext } from "../lib/notices";
import { NoteAlert } from "./notes/NoteEditor";

vi.mock("../hooks/useReducedMotion", () => ({ useReducedMotion: () => true }));
beforeEach(() => {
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
});
const props = () => ({
  availableVersion: "0.2.2",
  installing: false,
  restartNotice: false,
  onDismissRestart: vi.fn(),
  onDismissUpdate: vi.fn(),
  onInstall: vi.fn(),
  onRestart: vi.fn(),
  onReleaseNotes: vi.fn(),
});

it("offers installation, release notes and dismissal without a banner", () => {
  const callbacks = props();
  const { container } = render(<UpdateNotices {...callbacks} />);
  fireEvent.click(screen.getByRole("button", { name: "View release notes" }));
  fireEvent.click(screen.getByRole("button", { name: "Install" }));
  fireEvent.click(
    screen.getByRole("button", { name: "Dismiss update notice" }),
  );
  expect(callbacks.onReleaseNotes).toHaveBeenCalledOnce();
  expect(callbacks.onInstall).toHaveBeenCalledOnce();
  expect(callbacks.onDismissUpdate).toHaveBeenCalledOnce();
  expect(container.querySelector(".update-notice")).toBeNull();
});

it("transitions from installing to ready and waits for the restart action", () => {
  const callbacks = props();
  const view = render(<UpdateNotices {...callbacks} installing />);
  expect(screen.queryByRole("button", { name: "Install" })).toBeNull();
  view.rerender(
    <UpdateNotices {...callbacks} availableVersion={null} readyToRestart />,
  );
  expect(screen.getByText("Update ready to restart.")).toBeTruthy();
  expect(callbacks.onRestart).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Restart" }));
  expect(callbacks.onRestart).toHaveBeenCalledOnce();
});

it("keeps two indicators and their independent actions for notes and downloads", () => {
  const host = document.createElement("div");
  document.body.append(host);
  const callbacks = props(),
    keep = vi.fn(),
    discard = vi.fn();
  const view = render(
    <NoticeHostContext.Provider value={host}>
      <UpdateNotices {...callbacks} />
      <NoteAlert
        save="conflict"
        saveError=""
        onKeep={keep}
        onDiscard={discard}
        onRetry={vi.fn()}
      />
    </NoticeHostContext.Provider>,
  );
  expect(document.querySelectorAll(".connection-indicator")).toHaveLength(2);
  expect(
    screen.getByRole("button", { name: "Notes" }).getAttribute("aria-expanded"),
  ).toBe("true");
  expect(
    screen
      .getByRole("button", { name: "Updates" })
      .getAttribute("aria-expanded"),
  ).toBe("false");
  fireEvent.click(screen.getByRole("button", { name: "Keep my text" }));
  fireEvent.click(screen.getByRole("button", { name: "Discard and reload" }));
  expect(keep).toHaveBeenCalledOnce();
  expect(discard).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole("button", { name: "Updates" }));
  expect(
    screen.getByRole("button", { name: "Notes" }).getAttribute("aria-expanded"),
  ).toBe("false");
  view.unmount();
  host.remove();
});

it("dismisses the compact agent reconnection notice", () => {
  const callbacks = props();
  render(
    <UpdateNotices {...callbacks} availableVersion={null} restartNotice />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  expect(callbacks.onDismissRestart).toHaveBeenCalledOnce();
});
