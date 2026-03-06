import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { ThreadListEntry } from "../../../../logic";
import { SessionSidebar } from "../SessionSidebar";

function makeThread(
  partial: Partial<ThreadListEntry> & Pick<ThreadListEntry, "id" | "preview" | "cwd">,
): ThreadListEntry {
  return {
    id: partial.id,
    preview: partial.preview,
    name: partial.name ?? null,
    modelProvider: partial.modelProvider ?? "openai",
    cwd: partial.cwd,
    createdAt: partial.createdAt ?? 1,
    updatedAt: partial.updatedAt ?? 1,
    status: partial.status ?? { type: "idle" },
    archived: partial.archived ?? false,
    ephemeral: partial.ephemeral ?? false,
  };
}

function renderSidebar(threads: ThreadListEntry[], selectedThreadId: string | null) {
  const callbacks = {
    onRollbackDraftChange: vi.fn(),
    onStartNewThread: vi.fn(),
    onRefreshThreads: vi.fn(),
    onOpenAutomations: vi.fn(),
    onToggleShowArchived: vi.fn(),
    onSelectThread: vi.fn(),
    onRenameSelectedThread: vi.fn(),
    onResumeSelectedThread: vi.fn(),
    onForkSelectedThread: vi.fn(),
    onCompactSelectedThread: vi.fn(),
    onRollbackSelectedThread: vi.fn(),
    onToggleArchiveSelected: vi.fn(),
    onCreateSelectedWorktree: vi.fn(),
    onToggleSkills: vi.fn(),
    onOpenSettings: vi.fn(),
  };

  render(
    <SessionSidebar
      threads={threads}
      selectedThreadId={selectedThreadId}
      loading={false}
      error={null}
      selectedRowActions="archive"
      rollbackDraft="1"
      onRollbackDraftChange={callbacks.onRollbackDraftChange}
      onStartNewThread={callbacks.onStartNewThread}
      onRefreshThreads={callbacks.onRefreshThreads}
      onOpenAutomations={callbacks.onOpenAutomations}
      showArchivedThreads
      onToggleShowArchived={callbacks.onToggleShowArchived}
      onSelectThread={callbacks.onSelectThread}
      onRenameSelectedThread={callbacks.onRenameSelectedThread}
      onResumeSelectedThread={callbacks.onResumeSelectedThread}
      onForkSelectedThread={callbacks.onForkSelectedThread}
      onCompactSelectedThread={callbacks.onCompactSelectedThread}
      onRollbackSelectedThread={callbacks.onRollbackSelectedThread}
      onToggleArchiveSelected={callbacks.onToggleArchiveSelected}
      onCreateSelectedWorktree={callbacks.onCreateSelectedWorktree}
      onToggleSkills={callbacks.onToggleSkills}
      onOpenSettings={callbacks.onOpenSettings}
    />,
  );

  return callbacks;
}

describe("SessionSidebar", () => {
  it("surfaces a direct archive button on the active thread row", async () => {
    const user = userEvent.setup();
    const callbacks = renderSidebar(
      [makeThread({ id: "thread-1", preview: "Investigate renderer debt", cwd: "D:/github/codex", updatedAt: 2 })],
      "thread-1",
    );

    await user.click(screen.getByRole("button", { name: "Archive thread" }));

    expect(callbacks.onToggleArchiveSelected).toHaveBeenCalledTimes(1);
  });

  it("routes the selected thread archive action through the real row menu", async () => {
    const user = userEvent.setup();
    const callbacks = renderSidebar(
      [makeThread({ id: "thread-1", preview: "Investigate renderer debt", cwd: "D:/github/codex", updatedAt: 2 })],
      "thread-1",
    );

    await user.click(screen.getByRole("button", { name: "More actions" }));
    await user.click(screen.getByRole("menuitem", { name: "Archive" }));

    expect(callbacks.onSelectThread).toHaveBeenCalledWith("thread-1");
    expect(callbacks.onToggleArchiveSelected).toHaveBeenCalledTimes(1);
  });

  it("shows the unarchive action for archived threads on the real sidebar surface", async () => {
    const user = userEvent.setup();
    const callbacks = renderSidebar(
      [makeThread({ id: "thread-2", preview: "Archived thread", cwd: "D:/github/codex", archived: true, updatedAt: 2 })],
      "thread-2",
    );

    await user.click(screen.getByRole("button", { name: "More actions" }));
    const unarchiveButton = screen.getByRole("menuitem", { name: "Unarchive" });
    expect(unarchiveButton).toBeInTheDocument();

    await user.click(unarchiveButton);
    expect(callbacks.onToggleArchiveSelected).toHaveBeenCalledTimes(1);
  });
});
