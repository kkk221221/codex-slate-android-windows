import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { AgentRegistryEntry, ThreadListEntry, ToolEventEntry, TranscriptEntry } from "../../../../logic";
import { SessionSidebar } from "../SessionSidebar";
import { SessionTranscript } from "../SessionTranscript";

function makeThread(partial: Partial<ThreadListEntry> & Pick<ThreadListEntry, "id" | "preview" | "cwd">): ThreadListEntry {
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

function makeTranscriptEntry(markdown: string): TranscriptEntry {
  return {
    id: "msg-1",
    timestamp: 1,
    role: "assistant",
    markdown,
  };
}

function makeToolEvent(partial: Partial<ToolEventEntry> = {}): ToolEventEntry {
  return {
    id: partial.id ?? "event-1",
    timestamp: partial.timestamp ?? 1,
    kind: partial.kind ?? "itemCompleted",
    threadId: partial.threadId ?? "thread-1",
    turnId: partial.turnId ?? "turn-1",
    itemId: partial.itemId ?? "item-1",
    title: partial.title ?? "command: npm test",
    detail: partial.detail ?? "ok",
  };
}

function makeAgent(partial: Partial<AgentRegistryEntry> = {}): AgentRegistryEntry {
  return {
    threadId: partial.threadId ?? "worker-1",
    parentThreadId: partial.parentThreadId ?? "thread-1",
    observedByThreadIds: partial.observedByThreadIds ?? ["thread-1"],
    lastTool: partial.lastTool ?? "spawnAgent",
    lastCallStatus: partial.lastCallStatus ?? "inProgress",
    lastStatus: partial.lastStatus ?? "running",
    lastMessage: partial.lastMessage ?? "Installing dependencies...",
    lastPrompt: partial.lastPrompt ?? null,
    lastUpdatedAt: partial.lastUpdatedAt ?? 1,
    turnId: partial.turnId ?? "turn-1",
    itemId: partial.itemId ?? "item-1",
    failureCount: partial.failureCount ?? 0,
  };
}

describe("real-chain session components", () => {
  it("renders real thread sections instead of placeholder fixtures", () => {
    render(
      <SessionSidebar
        threads={[
          makeThread({ id: "thread-1", preview: "Investigate build errors", cwd: "D:/github/codex", updatedAt: 2 }),
          makeThread({ id: "thread-2", preview: "Archived thread", cwd: "D:/github/codex", archived: true, updatedAt: 1 }),
        ]}
        selectedThreadId="thread-1"
        loading={false}
        error={null}
        rollbackDraft=""
        onRollbackDraftChange={vi.fn()}
        onStartNewThread={vi.fn()}
        onRefreshThreads={vi.fn()}
        onOpenAutomations={vi.fn()}
        showArchivedThreads={true}
        onToggleShowArchived={vi.fn()}
        onSelectThread={vi.fn()}
        onRenameSelectedThread={vi.fn()}
        onResumeSelectedThread={vi.fn()}
        onForkSelectedThread={vi.fn()}
        onCompactSelectedThread={vi.fn()}
        onRollbackSelectedThread={vi.fn()}
        onToggleArchiveSelected={vi.fn()}
        onCreateSelectedWorktree={vi.fn()}
        onToggleSkills={vi.fn()}
        onOpenSettings={vi.fn()}
      />,
    );

    expect(screen.getByText("Recent")).toBeInTheDocument();
    expect(screen.getAllByText("Archived").length).toBeGreaterThan(0);
    expect(screen.getByText("Investigate build errors")).toBeInTheDocument();
    expect(screen.queryByText("AstroScope")).not.toBeInTheDocument();
    expect(screen.queryByText("Wanderlust")).not.toBeInTheDocument();
  });

  it("does not render fake running tool or collaboration rows", () => {
    render(
      <SessionTranscript
        transcript={[makeTranscriptEntry("Working on it...")]}
        liveAssistantMarkdown=""
        error={null}
        gitError={null}
        running
        toolEvents={[]}
        agentsRegistry={{}}
      />,
    );

    expect(screen.getByText("Thinking...")).toBeInTheDocument();
    expect(screen.queryByText("Search codebase: 'React'")).not.toBeInTheDocument();
    expect(screen.queryByText("BuildAgent")).not.toBeInTheDocument();
  });

  it("renders real tool and agent runtime data when present", () => {
    render(
      <SessionTranscript
        transcript={[makeTranscriptEntry("Working on it...")]}
        liveAssistantMarkdown=""
        error={null}
        gitError={null}
        running
        toolEvents={[makeToolEvent({ title: "command: npm test", kind: "itemStarted" })]}
        agentsRegistry={{ "worker-1": makeAgent() }}
      />,
    );

    expect(screen.getByText("command: npm test")).toBeInTheDocument();
    expect(screen.getByText("Collaboration Hub")).toBeInTheDocument();
    expect(screen.getByText("worker-1")).toBeInTheDocument();
    expect(screen.getByText("Installing dependencies...")).toBeInTheDocument();
  });
});
