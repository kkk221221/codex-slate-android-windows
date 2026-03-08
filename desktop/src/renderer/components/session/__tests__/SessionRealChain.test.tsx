import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { AgentRegistryEntry, ThreadListEntry, ToolEventEntry, TranscriptEntry } from "../../../../logic";
import type { ThreadItem } from "../../../../protocol/v2/ThreadItem";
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

function makeTranscriptEntry(markdown: string, turnId = "turn-1"): TranscriptEntry {
  return {
    id: "msg-1",
    timestamp: 1,
    role: "assistant",
    markdown,
    turnId,
  };
}

function makeToolEvent(partial: Partial<ToolEventEntry> = {}): ToolEventEntry {
  return {
    id: partial.id ?? "event-1",
    timestamp: partial.timestamp ?? 1,
    lastUpdatedAt: partial.lastUpdatedAt ?? partial.timestamp ?? 1,
    kind: partial.kind ?? "itemCompleted",
    threadId: partial.threadId ?? "thread-1",
    turnId: partial.turnId ?? "turn-1",
    itemId: partial.itemId ?? "item-1",
    title: partial.title ?? "command: npm test",
    detail: partial.detail ?? "ok",
    ...(partial.itemStatus ? { itemStatus: partial.itemStatus } : {}),
  };
}

function makeCommandItem(partial: Partial<Extract<ThreadItem, { type: "commandExecution" }>> = {}): Extract<ThreadItem, { type: "commandExecution" }> {
  return {
    type: "commandExecution",
    id: partial.id ?? "item-1",
    command: partial.command ?? "pnpm test",
    cwd: partial.cwd ?? "D:/github/codex",
    processId: partial.processId ?? null,
    status: partial.status ?? "completed",
    commandActions: partial.commandActions ?? [],
    aggregatedOutput: partial.aggregatedOutput ?? "All tests passed",
    exitCode: partial.exitCode ?? 0,
    durationMs: partial.durationMs ?? 42,
  };
}

function makeFileChangeItem(partial: Partial<Extract<ThreadItem, { type: "fileChange" }>> = {}): Extract<ThreadItem, { type: "fileChange" }> {
  return {
    type: "fileChange",
    id: partial.id ?? "file-item-1",
    status: partial.status ?? "completed",
    changes: partial.changes ?? [
      {
        path: "src/app.tsx",
        kind: { type: "update", move_path: null },
        diff: "@@ -1 +1 @@\n-console.log('old')\n+console.log('new')",
      },
    ],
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
  it("renders a generic workspace welcome state instead of prototype copy", () => {
    render(
      <SessionTranscript
        transcript={[]}
        liveAssistantMarkdown=""
        error={null}
        gitError={null}
        running={false}
        toolEvents={[]}
        agentsRegistry={{}}
        workspaceLabel="codex-full"
        workspacePath="D:/github/codex/codex-full"
        onUsePromptSuggestion={vi.fn()}
      />,
    );

    expect(screen.getByText("Workspace ready")).toBeInTheDocument();
    expect(screen.getByText("Start a new Codex task")).toBeInTheDocument();
    expect(screen.getByText("codex-full")).toBeInTheDocument();
    expect(screen.getByText("D:/github/codex/codex-full")).toBeInTheDocument();
    expect(screen.queryByText("AstroScope")).not.toBeInTheDocument();
  });

  it("renders real thread sections instead of placeholder fixtures", () => {
    render(
      <SessionSidebar
        onToggleCollapsed={vi.fn()}
        projects={[
          {
            id: "project-1",
            name: "默认 kkk",
            roots: ["D:/github/codex"],
            primaryRoot: "D:/github/codex",
            createdAt: 1,
            updatedAt: 1,
          },
        ]}
        selectedProjectId="project-1"
        threadProjectIdsByThreadId={{ "thread-1": "project-1", "thread-2": "project-1" }}
        threads={[
          makeThread({ id: "thread-1", preview: "Investigate build errors", cwd: "D:/github/codex", updatedAt: 2 }),
          makeThread({ id: "thread-2", preview: "Archived thread", cwd: "D:/github/codex", archived: true, updatedAt: 1 }),
        ]}
        selectedThreadId="thread-1"
        loading={false}
        error={null}
        projectsLoading={false}
        projectsError={null}
        rollbackDraft=""
        onRollbackDraftChange={vi.fn()}
        onStartNewThread={vi.fn()}
        onRefreshThreads={vi.fn()}
        onOpenAutomations={vi.fn()}
        showArchivedThreads={true}
        onToggleShowArchived={vi.fn()}
        onSelectProject={vi.fn()}
        onRenameProject={vi.fn()}
        onOpenProjectRoot={vi.fn()}
        onRemoveWorkspaceProjectRoot={vi.fn()}
        onSelectThread={vi.fn()}
        onRenameSelectedThread={vi.fn()}
        onResumeSelectedThread={vi.fn()}
        onForkSelectedThread={vi.fn()}
        onCompactSelectedThread={vi.fn()}
        onRollbackSelectedThread={vi.fn()}
        onToggleArchiveSelected={vi.fn()}
        onCreateSelectedWorktree={vi.fn()}
        onAddDirectory={vi.fn()}
        onToggleSkills={vi.fn()}
        onOpenSettings={vi.fn()}
      />,
    );

    expect(screen.getByText("默认 kkk")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Hide archived threads" })).toBeInTheDocument();
    expect(screen.getByText("Investigate build errors")).toBeInTheDocument();
    expect(screen.getByText("Archived thread")).toBeInTheDocument();
    expect(screen.queryByText("AstroScope")).not.toBeInTheDocument();
    expect(screen.queryByText("Wanderlust")).not.toBeInTheDocument();
  });

  it("renders markdown transcript content with structure instead of plain paragraphs", () => {
    render(
      <SessionTranscript
        transcript={[makeTranscriptEntry("## Review\n\n- Inspect reducers\n- Verify tests\n\n`pnpm test`")]}
        liveAssistantMarkdown=""
        error={null}
        gitError={null}
        toolEvents={[]}
        agentsRegistry={{}}
      />,
    );

    expect(screen.getByRole("heading", { name: "Review" })).toBeInTheDocument();
    expect(screen.getByText("Inspect reducers")).toBeInTheDocument();
    expect(screen.getByText("Verify tests")).toBeInTheDocument();
    expect(screen.getByText("pnpm test")).toBeInTheDocument();
  });

  it("hides completed tool activity behind the assistant segment toggle and expands details on demand", async () => {
    const user = userEvent.setup();
    render(
      <SessionTranscript
        transcript={[makeTranscriptEntry("Finished the task.", "turn-1")]}
        liveAssistantMarkdown=""
        error={null}
        gitError={null}
        toolEvents={[
          makeToolEvent({ id: "event-1", itemId: "item-1", kind: "itemStarted", title: "command: pnpm test", detail: "running" }),
          makeToolEvent({ id: "event-2", itemId: "item-1", kind: "commandOutput", title: "command output", detail: "stdout: ok" }),
          makeToolEvent({ id: "event-3", itemId: "item-1", kind: "itemCompleted", title: "command: pnpm test", detail: "All tests passed" }),
        ]}
        toolItems={[makeCommandItem()]}
        agentsRegistry={{}}
      />,
    );

    expect(screen.queryByText("pnpm test")).not.toBeInTheDocument();
    expect(screen.queryByText("Done")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /show tool activity for this response/i }));

    expect(screen.getByText("pnpm test")).toBeInTheDocument();
    expect(screen.getByLabelText("Done")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /pnpm test/i }));

    expect(screen.getByText("Command")).toBeInTheDocument();
    expect(screen.getByText("Directory")).toBeInTheDocument();
    expect(screen.getByText("D:/github/codex")).toBeInTheDocument();
    expect(screen.getByText("All tests passed")).toBeInTheDocument();
    expect(screen.queryByText("stdout: ok")).not.toBeInTheDocument();
  });

  it("shows the inner command instead of the shell wrapper in transcript tool rows", async () => {
    const user = userEvent.setup();
    render(
      <SessionTranscript
        transcript={[makeTranscriptEntry("Read the HTML files.", "turn-1")]}
        liveAssistantMarkdown=""
        error={null}
        gitError={null}
        toolEvents={[
          makeToolEvent({
            id: "event-ps-1",
            itemId: "item-ps-1",
            kind: "itemCompleted",
            title:
              "command: \"C:\\WINDOWS\\System32\\WindowsPowerShell\\v1.0\\powershell.exe\" -Command 'Get-Content -Raw about_codex.html'",
            detail: "done",
            itemStatus: "completed",
          }),
        ]}
        toolItems={[
          makeCommandItem({
            id: "item-ps-1",
            command:
              "\"C:\\WINDOWS\\System32\\WindowsPowerShell\\v1.0\\powershell.exe\" -Command 'Get-Content -Raw about_codex.html'",
            aggregatedOutput: "<html></html>",
          }),
        ]}
        agentsRegistry={{}}
      />,
    );

    await user.click(screen.getByRole("button", { name: /show tool activity for this response/i }));

    expect(screen.getByText("Get-Content -Raw about_codex.html")).toBeInTheDocument();
    expect(screen.queryByText(/powershell\.exe/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Get-Content -Raw about_codex\.html/i }));

    expect(screen.getByText("Raw invocation")).toBeInTheDocument();
    expect(screen.getByText(/powershell\.exe/i)).toBeInTheDocument();
  });

  it("renders failed tool traces as Failed instead of Done", async () => {
    const user = userEvent.setup();
    render(
      <SessionTranscript
        transcript={[makeTranscriptEntry("The command failed.", "turn-1")]}
        liveAssistantMarkdown=""
        error={null}
        gitError={null}
        toolEvents={[
          makeToolEvent({
            id: "event-failed-1",
            itemId: "item-failed-1",
            kind: "itemCompleted",
            title: "command: pnpm test",
            detail: "Command exited with code 1",
            itemStatus: "failed",
          }),
        ]}
        agentsRegistry={{}}
      />,
    );

    await user.click(screen.getByRole("button", { name: /show tool activity for this response/i }));

    expect(screen.getByText("pnpm test")).toBeInTheDocument();
    expect(screen.getByLabelText("Failed")).toBeInTheDocument();
    expect(screen.queryByText("Done")).not.toBeInTheDocument();
  });

  it("does not render fake running placeholders when only assistant text is present", () => {
    const { container } = render(
      <SessionTranscript
        transcript={[makeTranscriptEntry("Working on it...")]}
        liveAssistantMarkdown=""
        error={null}
        gitError={null}
        activeTurnId="turn-1"
        running
        toolEvents={[]}
        agentsRegistry={{}}
      />,
    );

    expect(screen.queryByText("Thinking...")).not.toBeInTheDocument();
    expect(screen.queryByText("Search codebase: 'React'")).not.toBeInTheDocument();
    expect(screen.queryByText("BuildAgent")).not.toBeInTheDocument();
  });

  it("keeps the active assistant response inside the latest turn block without a duplicate running bubble", () => {
    const { container } = render(
      <SessionTranscript
        transcript={[
          {
            id: "user-1",
            timestamp: 1,
            role: "user",
            markdown: "First request",
            turnId: "turn-1",
          },
          {
            id: "assistant-1",
            timestamp: 2,
            role: "assistant",
            markdown: "First answer",
            turnId: "turn-1",
          },
          {
            id: "user-2",
            timestamp: 3,
            role: "user",
            markdown: "Second request",
            turnId: "turn-2",
          },
        ]}
        liveAssistantMarkdown="Working on the second answer"
        error={null}
        gitError={null}
        activeTurnId="turn-2"
        running
        toolEvents={[]}
        agentsRegistry={{}}
      />,
    );

    const turnBlocks = Array.from(container.querySelectorAll(".transcript-turn"));
    expect(turnBlocks).toHaveLength(2);
    expect(turnBlocks[0]?.textContent).toContain("First request");
    expect(turnBlocks[0]?.textContent).toContain("First answer");
    expect(turnBlocks[1]?.textContent).toContain("Second request");
    expect(turnBlocks[1]?.textContent).toContain("Working on the second answer");
    expect(turnBlocks[1]?.textContent).not.toContain("Thinking...");
    expect(container.querySelectorAll(".transcript-msg--running")).toHaveLength(0);
  });

  it("attaches tool activity to the previous assistant segment instead of inserting it between segments", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <SessionTranscript
        transcript={[
          {
            id: "user-1",
            timestamp: 1,
            role: "user",
            markdown: "Do the task",
            turnId: "turn-1",
          },
          {
            id: "assistant-1",
            timestamp: 10,
            role: "assistant",
            markdown: "First model output",
            turnId: "turn-1",
          },
          {
            id: "assistant-2",
            timestamp: 30,
            role: "assistant",
            markdown: "Second model output",
            turnId: "turn-1",
          },
        ]}
        liveAssistantMarkdown=""
        error={null}
        gitError={null}
        toolEvents={[
          makeToolEvent({
            id: "event-inline-1",
            timestamp: 20,
            lastUpdatedAt: 20,
            turnId: "turn-1",
            itemId: "item-inline-1",
            kind: "itemCompleted",
            title: "command: pnpm test",
            detail: "done",
            itemStatus: "completed",
          }),
        ]}
        agentsRegistry={{}}
      />,
    );

    expect(screen.queryByText("pnpm test")).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /show tool activity for this response/i })).toHaveLength(1);

    await user.click(screen.getByRole("button", { name: /show tool activity for this response/i }));

    const toolRow = screen.getByText("pnpm test");
    expect(toolRow.closest(".transcript-segment")?.textContent).toContain("First model output");
    expect(toolRow.closest(".transcript-segment")?.textContent).not.toContain("Second model output");
    expect(container.querySelector(".transcript-turn")?.textContent).toContain("Second model output");
  });

  it("renders real tool and agent runtime data when present", () => {
    const { container } = render(
      <SessionTranscript
        transcript={[makeTranscriptEntry("Working on it...")]}
        liveAssistantMarkdown=""
        error={null}
        gitError={null}
        activeTurnId="turn-1"
        running
        toolEvents={[makeToolEvent({ title: "command: npm test", kind: "itemStarted" })]}
        agentsRegistry={{ "worker-1": makeAgent() }}
      />,
    );

    const activityLine = container.querySelector(".turn-activity__text");
    expect(activityLine?.textContent).toContain("npm test");
    expect(screen.getByText("Collaboration Hub")).toBeInTheDocument();
    expect(screen.getByText("worker-1")).toBeInTheDocument();
    expect(screen.getByText("Installing dependencies...")).toBeInTheDocument();
  });

  it("expands collaboration hub details with real agent metadata", async () => {
    const user = userEvent.setup();

    render(
      <SessionTranscript
        transcript={[makeTranscriptEntry("Working on it...")]}
        liveAssistantMarkdown=""
        error={null}
        gitError={null}
        activeTurnId="turn-1"
        running
        toolEvents={[]}
        agentsRegistry={{
          "worker-1": makeAgent({
            lastPrompt: "Review the reducers and report back.",
            observedByThreadIds: ["thread-1", "thread-2"],
            failureCount: 2,
          }),
        }}
      />,
    );

    expect(screen.queryByText("Last tool")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Show details/i }));

    expect(screen.getByText("Hide details")).toBeInTheDocument();
    expect(screen.getByText("Last tool")).toBeInTheDocument();
    expect(screen.getByText("Observed by")).toBeInTheDocument();
    expect(screen.getByText("thread-1, thread-2")).toBeInTheDocument();
    expect(screen.getByText("Review the reducers and report back.")).toBeInTheDocument();
  });

  it("keeps tool activity grouped under the assistant turn it belongs to", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <SessionTranscript
        transcript={[
          {
            id: "user-1",
            timestamp: 1,
            role: "user",
            markdown: "First request",
            turnId: "turn-1",
          },
          {
            id: "assistant-1",
            timestamp: 2,
            role: "assistant",
            markdown: "First answer",
            turnId: "turn-1",
          },
          {
            id: "user-2",
            timestamp: 3,
            role: "user",
            markdown: "Second request",
            turnId: "turn-2",
          },
          {
            id: "assistant-2",
            timestamp: 4,
            role: "assistant",
            markdown: "Second answer",
            turnId: "turn-2",
          },
        ]}
        liveAssistantMarkdown=""
        error={null}
        gitError={null}
        toolEvents={[
          makeToolEvent({
            id: "event-1",
            turnId: "turn-1",
            itemId: "item-1",
            kind: "itemCompleted",
            title: "command: pnpm test",
            detail: "done",
          }),
        ]}
        agentsRegistry={{}}
      />,
    );

    await user.click(screen.getByRole("button", { name: /show tool activity for this response/i }));

    const commandRow = screen.getByText("pnpm test");
    expect(commandRow.closest(".transcript-turn")?.textContent).toContain("First answer");
    expect(commandRow.closest(".transcript-turn")?.textContent).not.toContain("Second answer");
    expect(container.querySelectorAll(".transcript-turn")).toHaveLength(2);
  });

  it("shows only the latest live tool row under the current assistant response", () => {
    const { container } = render(
      <SessionTranscript
        transcript={[
          {
            id: "user-1",
            timestamp: 1,
            role: "user",
            markdown: "Do the task",
            turnId: "turn-1",
          },
          {
            id: "assistant-1",
            timestamp: 2,
            role: "assistant",
            markdown: "First answer",
            turnId: "turn-1",
          },
        ]}
        liveAssistantMarkdown="Current answer"
        error={null}
        gitError={null}
        activeTurnId="turn-1"
        running
        toolEvents={[
          makeToolEvent({
            id: "event-live-1",
            timestamp: 20,
            lastUpdatedAt: 20,
            turnId: "turn-1",
            itemId: "item-live-1",
            kind: "itemCompleted",
            title: "command: pnpm install",
            detail: "done",
            itemStatus: "completed",
          }),
          makeToolEvent({
            id: "event-live-2",
            timestamp: 30,
            lastUpdatedAt: 30,
            turnId: "turn-1",
            itemId: "item-live-2",
            kind: "itemStarted",
            title: "command: pnpm test",
            detail: "running",
            itemStatus: "inProgress",
          }),
        ]}
        agentsRegistry={{}}
      />,
    );

    const activityRows = Array.from(container.querySelectorAll(".turn-activity__text")).map((node) => node.textContent ?? "");
    expect(activityRows).toEqual(["pnpm test"]);
    expect(screen.queryByText("pnpm install")).not.toBeInTheDocument();
  });

  it("keeps file edits visible instead of hiding them behind the segment toggle", () => {
    render(
      <SessionTranscript
        transcript={[makeTranscriptEntry("Updated the project files.", "turn-1")]}
        liveAssistantMarkdown=""
        error={null}
        gitError={null}
        toolEvents={[
          makeToolEvent({
            id: "event-file-1",
            itemId: "file-item-1",
            kind: "itemCompleted",
            title: "file change: 1 file(s)",
            detail: "Updated src/app.tsx",
            itemStatus: "completed",
          }),
        ]}
        toolItems={[makeFileChangeItem()]}
        agentsRegistry={{}}
      />,
    );

    expect(screen.getByText("File change")).toBeInTheDocument();
    expect(screen.getByLabelText("Done")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /show tool activity for this response/i })).not.toBeInTheDocument();
  });
});
