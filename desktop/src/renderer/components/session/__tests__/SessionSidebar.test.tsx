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

function renderSidebar(
  threads: ThreadListEntry[],
  selectedThreadId: string | null,
  options?: {
    projects?: Array<{
      id: string;
      name: string;
      roots: string[];
      primaryRoot: string;
      createdAt: number;
      updatedAt: number;
    }>;
    selectedProjectId?: string | null;
    threadProjectIdsByThreadId?: Record<string, string>;
    pinnedThreadIdsByThreadId?: Record<string, boolean>;
  },
) {
  const callbacks = {
    onToggleCollapsed: vi.fn(),
    onRollbackDraftChange: vi.fn(),
    onStartNewThread: vi.fn(),
    onRefreshThreads: vi.fn(),
    onOpenAutomations: vi.fn(),
    onToggleShowArchived: vi.fn(),
    onSelectProject: vi.fn(),
    onRenameProject: vi.fn(),
    onOpenProjectRoot: vi.fn(),
    onRemoveWorkspaceProjectRoot: vi.fn(),
    onSelectThread: vi.fn(),
    onRenameSelectedThread: vi.fn(),
    onResumeSelectedThread: vi.fn(),
    onForkSelectedThread: vi.fn(),
    onCompactSelectedThread: vi.fn(),
    onRollbackSelectedThread: vi.fn(),
    onToggleArchiveSelected: vi.fn(),
    onToggleArchiveThread: vi.fn(),
    onTogglePinnedThread: vi.fn(),
    onCreateSelectedWorktree: vi.fn(),
    onCreateWorktreeForThread: vi.fn(),
    onAddDirectory: vi.fn(),
    onToggleSkills: vi.fn(),
    onOpenSettings: vi.fn(),
  };

  render(
    <SessionSidebar
      onToggleCollapsed={callbacks.onToggleCollapsed}
      projects={
        options?.projects ?? [
          {
            id: "project-1",
            name: "默认 kkk",
            roots: ["D:/github/codex"],
            primaryRoot: "D:/github/codex",
            createdAt: 1,
            updatedAt: 1,
          },
        ]
      }
      selectedProjectId={options?.selectedProjectId ?? "project-1"}
      threadProjectIdsByThreadId={options?.threadProjectIdsByThreadId ?? { "thread-1": "project-1" }}
      pinnedThreadIdsByThreadId={options?.pinnedThreadIdsByThreadId ?? {}}
      threads={threads}
      selectedThreadId={selectedThreadId}
      loading={false}
      error={null}
      projectsLoading={false}
      projectsError={null}
      selectedRowActions="archive"
      rollbackDraft="1"
      onRollbackDraftChange={callbacks.onRollbackDraftChange}
      onStartNewThread={callbacks.onStartNewThread}
      onRefreshThreads={callbacks.onRefreshThreads}
      onOpenAutomations={callbacks.onOpenAutomations}
      showArchivedThreads
      onToggleShowArchived={callbacks.onToggleShowArchived}
      onSelectProject={callbacks.onSelectProject}
      onRenameProject={callbacks.onRenameProject}
      onOpenProjectRoot={callbacks.onOpenProjectRoot}
      onRemoveWorkspaceProjectRoot={callbacks.onRemoveWorkspaceProjectRoot}
      onSelectThread={callbacks.onSelectThread}
      onRenameSelectedThread={callbacks.onRenameSelectedThread}
      onResumeSelectedThread={callbacks.onResumeSelectedThread}
      onForkSelectedThread={callbacks.onForkSelectedThread}
      onCompactSelectedThread={callbacks.onCompactSelectedThread}
      onRollbackSelectedThread={callbacks.onRollbackSelectedThread}
      onToggleArchiveSelected={callbacks.onToggleArchiveSelected}
      onToggleArchiveThread={callbacks.onToggleArchiveThread}
      onTogglePinnedThread={callbacks.onTogglePinnedThread}
      onCreateSelectedWorktree={callbacks.onCreateSelectedWorktree}
      onCreateWorktreeForThread={callbacks.onCreateWorktreeForThread}
      onAddDirectory={callbacks.onAddDirectory}
      onToggleSkills={callbacks.onToggleSkills}
      onOpenSettings={callbacks.onOpenSettings}
    />,
  );

  return callbacks;
}

describe("SessionSidebar", () => {
  it("routes the add-directory control through the real callback", async () => {
    const user = userEvent.setup();
    const callbacks = renderSidebar(
      [makeThread({ id: "thread-1", preview: "Investigate renderer debt", cwd: "D:/github/codex", updatedAt: 2 })],
      "thread-1",
    );

    await user.click(screen.getByRole("button", { name: "Add directory" }));

    expect(callbacks.onAddDirectory).toHaveBeenCalledTimes(1);
  });

  it("supports collapsing into a compact rail", async () => {
    const user = userEvent.setup();
    const callbacks = {
      onToggleCollapsed: vi.fn(),
      onRollbackDraftChange: vi.fn(),
      onStartNewThread: vi.fn(),
      onRefreshThreads: vi.fn(),
      onOpenAutomations: vi.fn(),
      onToggleShowArchived: vi.fn(),
      onSelectProject: vi.fn(),
      onRenameProject: vi.fn(),
      onOpenProjectRoot: vi.fn(),
      onRemoveWorkspaceProjectRoot: vi.fn(),
      onSelectThread: vi.fn(),
      onRenameSelectedThread: vi.fn(),
      onResumeSelectedThread: vi.fn(),
      onForkSelectedThread: vi.fn(),
      onCompactSelectedThread: vi.fn(),
      onRollbackSelectedThread: vi.fn(),
      onToggleArchiveSelected: vi.fn(),
      onToggleArchiveThread: vi.fn(),
      onTogglePinnedThread: vi.fn(),
      onCreateSelectedWorktree: vi.fn(),
      onCreateWorktreeForThread: vi.fn(),
      onAddDirectory: vi.fn(),
      onToggleSkills: vi.fn(),
      onOpenSettings: vi.fn(),
    };

    render(
      <SessionSidebar
        collapsed
        onToggleCollapsed={callbacks.onToggleCollapsed}
        projects={[
          {
            id: "project-1",
            name: "11",
            roots: ["C:/Users/kkk/Desktop/11"],
            primaryRoot: "C:/Users/kkk/Desktop/11",
            createdAt: 1,
            updatedAt: 1,
          },
        ]}
        selectedProjectId="project-1"
        threadProjectIdsByThreadId={{}}
        pinnedThreadIdsByThreadId={{}}
        threads={[]}
        selectedThreadId={null}
        loading={false}
        error={null}
        projectsLoading={false}
        projectsError={null}
        selectedRowActions="archive"
        rollbackDraft="1"
        onRollbackDraftChange={callbacks.onRollbackDraftChange}
        onStartNewThread={callbacks.onStartNewThread}
        onRefreshThreads={callbacks.onRefreshThreads}
        onOpenAutomations={callbacks.onOpenAutomations}
        showArchivedThreads={false}
        onToggleShowArchived={callbacks.onToggleShowArchived}
        onSelectProject={callbacks.onSelectProject}
        onRenameProject={callbacks.onRenameProject}
        onOpenProjectRoot={callbacks.onOpenProjectRoot}
        onRemoveWorkspaceProjectRoot={callbacks.onRemoveWorkspaceProjectRoot}
        onSelectThread={callbacks.onSelectThread}
        onRenameSelectedThread={callbacks.onRenameSelectedThread}
        onResumeSelectedThread={callbacks.onResumeSelectedThread}
        onForkSelectedThread={callbacks.onForkSelectedThread}
        onCompactSelectedThread={callbacks.onCompactSelectedThread}
        onRollbackSelectedThread={callbacks.onRollbackSelectedThread}
        onToggleArchiveSelected={callbacks.onToggleArchiveSelected}
        onToggleArchiveThread={callbacks.onToggleArchiveThread}
        onTogglePinnedThread={callbacks.onTogglePinnedThread}
        onCreateSelectedWorktree={callbacks.onCreateSelectedWorktree}
        onCreateWorktreeForThread={callbacks.onCreateWorktreeForThread}
        onAddDirectory={callbacks.onAddDirectory}
        onToggleSkills={callbacks.onToggleSkills}
        onOpenSettings={callbacks.onOpenSettings}
      />,
    );

    expect(screen.queryByText("Threads")).not.toBeInTheDocument();
    expect(screen.queryByText("11")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Expand sidebar" }));

    expect(callbacks.onToggleCollapsed).toHaveBeenCalledTimes(1);
  });

  it("surfaces a direct archive button on the active thread row", async () => {
    const user = userEvent.setup();
    const callbacks = renderSidebar(
      [makeThread({ id: "thread-1", preview: "Investigate renderer debt", cwd: "D:/github/codex", updatedAt: 2 })],
      "thread-1",
    );

    await user.click(screen.getByRole("button", { name: "Archive thread" }));

    expect(callbacks.onToggleArchiveThread).toHaveBeenCalledWith("thread-1");
  });

  it("routes the hover action buttons to the hovered thread instead of the selected one", async () => {
    const user = userEvent.setup();
    const callbacks = renderSidebar(
      [
        makeThread({ id: "thread-1", preview: "Selected thread", cwd: "D:/github/codex", updatedAt: 2 }),
        makeThread({ id: "thread-2", preview: "Hovered thread", cwd: "D:/github/Win-Codex", updatedAt: 1 }),
      ],
      "thread-1",
      { threadProjectIdsByThreadId: { "thread-1": "project-1", "thread-2": "project-1" } },
    );

    await user.click(screen.getAllByRole("button", { name: "Archive thread" })[1]);

    expect(callbacks.onToggleArchiveThread).toHaveBeenCalledWith("thread-2");
    expect(callbacks.onToggleArchiveSelected).not.toHaveBeenCalled();
  });

  it("shows pinned threads above newer unpinned threads in the same directory", () => {
    renderSidebar(
      [
        makeThread({ id: "thread-1", preview: "Newer thread", cwd: "D:/github/codex", updatedAt: 20 }),
        makeThread({ id: "thread-2", preview: "Pinned older thread", cwd: "D:/github/codex", updatedAt: 10 }),
      ],
      "thread-1",
      {
        threadProjectIdsByThreadId: { "thread-1": "project-1", "thread-2": "project-1" },
        pinnedThreadIdsByThreadId: { "thread-2": true },
      },
    );

    const pinnedNode = screen.getByText("Pinned older thread");
    const newerNode = screen.getByText("Newer thread");

    expect(pinnedNode.compareDocumentPosition(newerNode) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
  });

  it("toggles pin state from the leading pin control", async () => {
    const user = userEvent.setup();
    const callbacks = renderSidebar(
      [makeThread({ id: "thread-1", preview: "Investigate renderer debt", cwd: "D:/github/codex", updatedAt: 2 })],
      "thread-1",
    );

    await user.click(screen.getByRole("button", { name: "Pin thread" }));

    expect(callbacks.onTogglePinnedThread).toHaveBeenCalledWith("thread-1");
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
      { threadProjectIdsByThreadId: { "thread-2": "project-1" } },
    );

    await user.click(screen.getByRole("button", { name: "More actions" }));
    const unarchiveButton = screen.getByRole("menuitem", { name: "Unarchive" });
    expect(unarchiveButton).toBeInTheDocument();

    await user.click(unarchiveButton);
    expect(callbacks.onToggleArchiveSelected).toHaveBeenCalledTimes(1);
  });

  it("renders directory groups and allows directory actions", async () => {
    const user = userEvent.setup();
    const callbacks = renderSidebar(
      [
        makeThread({ id: "thread-1", preview: "Investigate renderer debt", cwd: "D:/github/codex", updatedAt: 2 }),
        makeThread({ id: "thread-2", preview: "Second repo task", cwd: "D:/github/Win-Codex", updatedAt: 1 }),
      ],
      "thread-1",
      {
        projects: [
          {
            id: "project-1",
            name: "默认 kkk",
            roots: ["D:/github/codex"],
            primaryRoot: "D:/github/codex",
            createdAt: 1,
            updatedAt: 1,
          },
          {
            id: "project-2",
            name: "Win-Codex",
            roots: ["D:/github/Win-Codex"],
            primaryRoot: "D:/github/Win-Codex",
            createdAt: 1,
            updatedAt: 1,
          },
        ],
        selectedProjectId: "project-1",
        threadProjectIdsByThreadId: { "thread-1": "project-1", "thread-2": "project-2" },
      },
    );

    expect(screen.getByText("默认 kkk")).toBeInTheDocument();
    expect(screen.getByText("Win-Codex")).toBeInTheDocument();
    expect(screen.getByText("Second repo task")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Win-Codex" }));
    expect(callbacks.onSelectProject).toHaveBeenCalledWith("project-2");

    await user.click(screen.getByRole("button", { name: "More actions for Win-Codex" }));
    await user.click(screen.getByRole("menuitem", { name: "Rename directory" }));
    await user.type(screen.getByRole("textbox"), " custom");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(callbacks.onRenameProject).toHaveBeenCalledWith("project-2", "Win-Codex custom");
  });

  it("collapses and expands a directory from the leading directory toggle", async () => {
    const user = userEvent.setup();
    renderSidebar(
      [
        makeThread({ id: "thread-1", preview: "Investigate renderer debt", cwd: "D:/github/codex", updatedAt: 2 }),
        makeThread({ id: "thread-2", preview: "Second repo task", cwd: "D:/github/Win-Codex", updatedAt: 1 }),
      ],
      "thread-1",
      {
        projects: [
          {
            id: "project-1",
            name: "榛樿 kkk",
            roots: ["D:/github/codex"],
            primaryRoot: "D:/github/codex",
            createdAt: 1,
            updatedAt: 1,
          },
          {
            id: "project-2",
            name: "Win-Codex",
            roots: ["D:/github/Win-Codex"],
            primaryRoot: "D:/github/Win-Codex",
            createdAt: 1,
            updatedAt: 1,
          },
        ],
        selectedProjectId: "project-1",
        threadProjectIdsByThreadId: { "thread-1": "project-1", "thread-2": "project-2" },
      },
    );

    expect(screen.getByText("Second repo task")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Collapse directory Win-Codex" }));
    expect(screen.getByText("Second repo task").closest(".directory-section__threads")).toHaveAttribute("hidden");

    await user.click(screen.getByRole("button", { name: "Expand directory Win-Codex" }));
    expect(screen.getByText("Second repo task").closest(".directory-section__threads")).not.toHaveAttribute("hidden");
  });

  it("shows empty directory groups but does not synthesize fallback directory groups", () => {
    renderSidebar(
      [makeThread({ id: "thread-9", preview: "Loose thread", cwd: "D:/github/loose", updatedAt: 3 })],
      "thread-9",
      {
        projects: [
          {
            id: "project-1",
            name: "默认 kkk",
            roots: ["D:/github/codex"],
            primaryRoot: "D:/github/codex",
            createdAt: 1,
            updatedAt: 1,
          },
        ],
        selectedProjectId: "project-1",
        threadProjectIdsByThreadId: {},
      },
    );

    expect(screen.getByText("No threads")).toBeInTheDocument();
    expect(screen.queryByText("loose")).not.toBeInTheDocument();
    expect(screen.queryByText("Loose thread")).not.toBeInTheDocument();
  });
});
