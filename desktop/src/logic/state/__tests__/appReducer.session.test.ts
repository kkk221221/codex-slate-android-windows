import { describe, expect, it } from "vitest";
import { appReducer, createInitialState } from "../appReducer";
import type { PendingApprovalRequest, ThreadListEntry, ToolEventEntry } from "../appTypes";

function makeCommandApproval(id: string, requestId: string): PendingApprovalRequest {
  return {
    kind: "command",
    id,
    requestId,
    threadId: "thread-1",
    turnId: "turn-1",
    itemId: "item-1",
    createdAt: 1,
    submitting: false,
    submitted: false,
    error: null,
    params: {
      threadId: "thread-1",
      turnId: "turn-1",
      itemId: "item-1",
      command: "dir",
      cwd: "D:/github/codex",
      reason: "needs command execution",
    },
    selectedDecision: "accept",
  };
}

function makeThread(threadId: string, cwd: string): ThreadListEntry {
  return {
    id: threadId,
    preview: threadId,
    name: threadId,
    modelProvider: "openai",
    cwd,
    createdAt: 1,
    updatedAt: 1,
    status: { type: "active", activeFlags: [] },
    archived: false,
    ephemeral: true,
  };
}

function makeToolEvent(
  threadId: string,
  turnId: string,
  itemId: string,
  kind: ToolEventEntry["kind"],
  detail: string,
): ToolEventEntry {
  return {
    id: `${threadId}-${turnId}-${itemId}-${kind}`,
    timestamp: 1,
    kind,
    threadId,
    turnId,
    itemId,
    title: `tool:${itemId}`,
    detail,
  };
}

describe("appReducer session", () => {
  it("keeps the git panel separate from the shared right panel", () => {
    let state = createInitialState();

    state = appReducer(state, { type: "session/gitPanel/open", open: true });
    expect(state.session.gitPanelOpen).toBe(true);
    expect(state.session.panelOpen).toBe(false);

    state = appReducer(state, { type: "session/panel/tab", tab: "toolEvents" });
    expect(state.session.panelOpen).toBe(true);
    expect(state.session.gitPanelOpen).toBe(false);
  });

  it("ignores thread-scoped delta actions for non-active thread", () => {
    let state = createInitialState();
    state = appReducer(state, { type: "session/thread", threadId: "thread-1" });

    const next = appReducer(state, {
      type: "session/agent/delta",
      threadId: "thread-2",
      turnId: "turn-1",
      delta: "ignored",
    });

    expect(next).toBe(state);
    expect(next.session.liveAssistantMarkdown).toBe("");
  });

  it("keeps thread selection empty when workspace projects load inside the new-thread view", () => {
    let state = createInitialState();
    state = appReducer(state, { type: "session/mainView/set", mainView: "newThread" });

    const next = appReducer(state, {
      type: "session/projects/load/success",
      projects: [
        {
          id: "project-1",
          name: "codex",
          roots: ["D:/github/codex"],
          primaryRoot: "D:/github/codex",
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      selectedProjectId: "project-1",
      threadProjectIdsByThreadId: { "thread-1": "project-1" },
    });

    expect(next.session.mainView).toBe("newThread");
    expect(next.session.selectedProjectId).toBe("project-1");
    expect(next.session.selectedThreadId).toBeNull();
  });

  it("keeps thread selection empty when thread pages load inside the new-thread view", () => {
    let state = createInitialState();
    state = appReducer(state, {
      type: "session/projects/load/success",
      projects: [
        {
          id: "project-1",
          name: "codex",
          roots: ["D:/github/codex"],
          primaryRoot: "D:/github/codex",
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      selectedProjectId: "project-1",
      threadProjectIdsByThreadId: { "thread-1": "project-1" },
    });
    state = appReducer(state, { type: "session/mainView/set", mainView: "newThread" });

    const next = appReducer(state, {
      type: "session/threads/load/success",
      threads: [makeThread("thread-1", "D:/github/codex")],
    });

    expect(next.session.mainView).toBe("newThread");
    expect(next.session.selectedThreadId).toBeNull();
  });

  it("activates the selected project thread immediately when workspace projects load in chat view", () => {
    let state = createInitialState();
    state = appReducer(state, { type: "session/thread/upsert", thread: makeThread("thread-1", "D:/github/codex") });
    state = appReducer(state, { type: "session/thread/upsert", thread: makeThread("thread-2", "D:/github/other") });

    const next = appReducer(state, {
      type: "session/projects/load/success",
      projects: [
        {
          id: "project-1",
          name: "codex",
          roots: ["D:/github/codex"],
          primaryRoot: "D:/github/codex",
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      selectedProjectId: "project-1",
      threadProjectIdsByThreadId: { "thread-1": "project-1" },
    });

    expect(next.session.selectedThreadId).toBe("thread-1");
    expect(next.session.threadId).toBe("thread-1");
  });

  it("activates the fallback thread immediately when thread pages load in chat view", () => {
    let state = createInitialState();
    state = appReducer(state, {
      type: "session/projects/load/success",
      projects: [
        {
          id: "project-1",
          name: "codex",
          roots: ["D:/github/codex"],
          primaryRoot: "D:/github/codex",
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      selectedProjectId: "project-1",
      threadProjectIdsByThreadId: { "thread-1": "project-1" },
    });

    const next = appReducer(state, {
      type: "session/threads/load/success",
      threads: [makeThread("thread-1", "D:/github/codex")],
    });

    expect(next.session.selectedThreadId).toBe("thread-1");
    expect(next.session.threadId).toBe("thread-1");
  });

  it("treats thread selection as an immediate thread activation", () => {
    let state = createInitialState();
    state = appReducer(state, { type: "session/thread/upsert", thread: makeThread("thread-1", "D:/one") });

    const next = appReducer(state, { type: "session/thread/select", threadId: "thread-1" });

    expect(next.session.selectedThreadId).toBe("thread-1");
    expect(next.session.threadId).toBe("thread-1");
    expect(next.session.mainView).toBe("chat");
  });

  it("clears stale runtime content when switching to a thread without a saved view", () => {
    let state = createInitialState();
    state = appReducer(state, { type: "session/thread/upsert", thread: makeThread("thread-1", "D:/one") });
    state = appReducer(state, { type: "session/thread/upsert", thread: makeThread("thread-2", "D:/two") });
    state = appReducer(state, { type: "session/thread", threadId: "thread-1" });
    state = appReducer(state, {
      type: "session/turn/start",
      threadId: "thread-1",
      turnId: "turn-1",
      prompt: "hello from thread 1",
    });
    state = appReducer(state, {
      type: "session/agent/delta",
      threadId: "thread-1",
      turnId: "turn-1",
      delta: "assistant thread 1",
    });
    state = appReducer(state, {
      type: "session/toolEvent/add",
      event: makeToolEvent("thread-1", "turn-1", "item-1", "itemStarted", "starting"),
    });

    const next = appReducer(state, { type: "session/thread", threadId: "thread-2" });

    expect(next.session.threadId).toBe("thread-2");
    expect(next.session.transcript).toEqual([]);
    expect(next.session.liveAssistantMarkdown).toBe("");
    expect(next.session.toolEvents).toEqual([]);
    expect(next.session.threadViewsById["thread-1"]).toMatchObject({
      transcript: expect.arrayContaining([
        expect.objectContaining({
          role: "user",
          markdown: "hello from thread 1",
          turnId: "turn-1",
        }),
      ]),
      liveAssistantMarkdown: "assistant thread 1",
      toolEvents: [expect.objectContaining({ threadId: "thread-1", turnId: "turn-1" })],
    });
  });

  it("falls back to the next available thread immediately when the active thread closes", () => {
    let state = createInitialState();
    state = appReducer(state, { type: "session/thread/upsert", thread: makeThread("thread-1", "D:/one") });
    state = appReducer(state, { type: "session/thread/upsert", thread: makeThread("thread-2", "D:/two") });
    state = appReducer(state, { type: "session/thread/select", threadId: "thread-1" });

    const next = appReducer(state, {
      type: "session/thread/closed",
      threadId: "thread-1",
    });

    expect(next.session.selectedThreadId).toBe("thread-2");
    expect(next.session.threadId).toBe("thread-2");
  });

  it("restores the saved runtime view when switching back to a previous thread", () => {
    let state = createInitialState();
    state = appReducer(state, { type: "session/thread/upsert", thread: makeThread("thread-1", "D:/one") });
    state = appReducer(state, { type: "session/thread/upsert", thread: makeThread("thread-2", "D:/two") });
    state = appReducer(state, { type: "session/thread", threadId: "thread-1" });
    state = appReducer(state, {
      type: "session/turn/start",
      threadId: "thread-1",
      turnId: "turn-1",
      prompt: "thread 1 prompt",
    });
    state = appReducer(state, {
      type: "session/agent/delta",
      threadId: "thread-1",
      turnId: "turn-1",
      delta: "thread 1 answer",
    });

    state = appReducer(state, { type: "session/thread", threadId: "thread-2" });
    state = appReducer(state, {
      type: "session/turn/start",
      threadId: "thread-2",
      turnId: "turn-2",
      prompt: "thread 2 prompt",
    });
    state = appReducer(state, {
      type: "session/agent/delta",
      threadId: "thread-2",
      turnId: "turn-2",
      delta: "thread 2 answer",
    });

    const restored = appReducer(state, { type: "session/thread", threadId: "thread-1" });

    expect(restored.session.threadId).toBe("thread-1");
    expect(restored.session.activeTurnId).toBe("turn-1");
    expect(restored.session.transcript).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          role: "user",
          markdown: "thread 1 prompt",
          turnId: "turn-1",
        }),
      ]),
    );
    expect(restored.session.liveAssistantMarkdown).toBe("thread 1 answer");
    expect(restored.session.threadViewsById["thread-2"]).toMatchObject({
      activeTurnId: "turn-2",
      liveAssistantMarkdown: "thread 2 answer",
      transcript: expect.arrayContaining([
        expect.objectContaining({
          markdown: "thread 2 prompt",
          turnId: "turn-2",
        }),
      ]),
    });
  });

  it("stores hydrated thread content as a dedicated thread view snapshot", () => {
    let state = createInitialState();
    state = appReducer(state, { type: "session/thread/upsert", thread: makeThread("thread-1", "D:/one") });
    state = appReducer(state, { type: "session/thread/upsert", thread: makeThread("thread-2", "D:/two") });
    state = appReducer(state, { type: "session/thread", threadId: "thread-1" });
    state = appReducer(state, {
      type: "session/turn/start",
      threadId: "thread-1",
      turnId: "turn-1",
      prompt: "thread 1 prompt",
    });

    const hydrated = appReducer(state, {
      type: "session/thread/hydrate",
      threadId: "thread-2",
      transcript: [
        {
          id: "assistant-2",
          timestamp: 2,
          role: "assistant",
          markdown: "hydrated thread 2",
          turnId: "turn-2",
        },
      ],
      toolEvents: [makeToolEvent("thread-2", "turn-2", "item-2", "itemCompleted", "done")],
      toolItems: [],
    });

    expect(hydrated.session.threadId).toBe("thread-2");
    expect(hydrated.session.transcript).toEqual([
      expect.objectContaining({
        role: "assistant",
        markdown: "hydrated thread 2",
        turnId: "turn-2",
      }),
    ]);
    expect(hydrated.session.threadViewsById["thread-1"]).toMatchObject({
      activeTurnId: "turn-1",
      transcript: expect.arrayContaining([
        expect.objectContaining({
          markdown: "thread 1 prompt",
          turnId: "turn-1",
        }),
      ]),
    });
    expect(hydrated.session.threadViewsById["thread-2"]).toMatchObject({
      transcript: expect.arrayContaining([
        expect.objectContaining({
          markdown: "hydrated thread 2",
          turnId: "turn-2",
        }),
      ]),
      toolEvents: [expect.objectContaining({ threadId: "thread-2", turnId: "turn-2" })],
    });
  });

  it("updates a background thread snapshot when its turn completes after switching away", () => {
    let state = createInitialState();
    state = appReducer(state, { type: "session/thread/upsert", thread: makeThread("thread-a", "D:/one") });
    state = appReducer(state, { type: "session/thread/upsert", thread: makeThread("thread-b", "D:/two") });
    state = appReducer(state, { type: "session/thread", threadId: "thread-a" });
    state = appReducer(state, {
      type: "session/turn/start",
      threadId: "thread-a",
      turnId: "turn-a",
      prompt: "hello",
    });
    state = appReducer(state, {
      type: "session/agent/final",
      threadId: "thread-a",
      turnId: "turn-a",
      text: "done",
    });
    state = appReducer(state, { type: "session/thread", threadId: "thread-b" });

    const completed = appReducer(state, {
      type: "session/turn/status",
      threadId: "thread-a",
      turnId: "turn-a",
      status: "completed",
      error: null,
    });

    expect(completed.session.threadId).toBe("thread-b");
    expect(completed.session.threadViewsById["thread-a"]).toMatchObject({
      activeTurnId: null,
      running: false,
      turnStatus: "completed",
      liveAssistantMarkdown: "",
      transcript: expect.arrayContaining([
        expect.objectContaining({
          role: "user",
          markdown: "hello",
          turnId: "turn-a",
        }),
        expect.objectContaining({
          role: "assistant",
          markdown: "done",
          turnId: "turn-a",
        }),
      ]),
    });
  });

  it("flushes live reasoning/assistant output into transcript when turn completes", () => {
    let state = createInitialState();
    state = appReducer(state, {
      type: "session/turn/start",
      threadId: "thread-1",
      turnId: "turn-1",
      prompt: "Explain this project",
    });
    state = appReducer(state, {
      type: "session/reasoning/delta",
      threadId: "thread-1",
      turnId: "turn-1",
      delta: "reasoning-stream",
    });
    state = appReducer(state, {
      type: "session/agent/delta",
      threadId: "thread-1",
      turnId: "turn-1",
      delta: "assistant-stream",
    });

    const completed = appReducer(state, {
      type: "session/turn/status",
      threadId: "thread-1",
      turnId: "turn-1",
      status: "completed",
      error: null,
    });

    expect(completed.session.running).toBe(false);
    expect(completed.session.turnStatus).toBe("completed");
    expect(completed.session.liveAssistantMarkdown).toBe("");
    expect(completed.session.liveReasoningMarkdown).toBe("");
    expect(completed.session.activeTurnId).toBeNull();
    expect(completed.session.transcript.map((entry) => entry.role)).toEqual([
      "user",
      "reasoning",
      "assistant",
    ]);
  });

  it("preserves multiple finalized assistant segments within the same turn", () => {
    let state = createInitialState();
    state = appReducer(state, {
      type: "session/turn/start",
      threadId: "thread-1",
      turnId: "turn-1",
      prompt: "Do the work",
    });

    state = appReducer(state, {
      type: "session/agent/final",
      threadId: "thread-1",
      turnId: "turn-1",
      text: "First answer chunk",
    });
    state = appReducer(state, {
      type: "session/agent/final",
      threadId: "thread-1",
      turnId: "turn-1",
      text: "Second answer chunk",
    });

    expect(state.session.liveAssistantMarkdown).toBe("");
    expect(
      state.session.transcript.filter((entry) => entry.role === "assistant").map((entry) => entry.markdown),
    ).toEqual(["First answer chunk", "Second answer chunk"]);
  });

  it("requires thread+turn match for plan and diff updates", () => {
    let state = createInitialState();
    state = appReducer(state, {
      type: "session/turn/start",
      threadId: "thread-1",
      turnId: "turn-1",
      prompt: "prompt",
    });

    const wrongThread = appReducer(state, {
      type: "session/turn/plan",
      threadId: "thread-2",
      turnId: "turn-1",
      explanation: "bad",
      steps: [],
    });
    expect(wrongThread).toBe(state);

    const wrongTurn = appReducer(state, {
      type: "session/turn/diff",
      threadId: "thread-1",
      turnId: "turn-2",
      diff: "bad-diff",
    });
    expect(wrongTurn).toBe(state);

    const matched = appReducer(state, {
      type: "session/turn/planDelta",
      threadId: "thread-1",
      turnId: "turn-1",
      itemId: "item-1",
      delta: "ok",
    });
    expect(matched.session.turnPlanDelta).toBe("ok");
  });

  it("preserves prior turn plan proposals when a new turn starts", () => {
    let state = createInitialState();
    state = appReducer(state, {
      type: "session/turn/start",
      threadId: "thread-1",
      turnId: "turn-1",
      prompt: "plan this",
    });
    state = appReducer(state, {
      type: "session/turn/plan",
      threadId: "thread-1",
      turnId: "turn-1",
      explanation: "Explain the plan",
      steps: [{ step: "A", status: "pending" }],
    });
    state = appReducer(state, {
      type: "session/turn/planDelta",
      threadId: "thread-1",
      turnId: "turn-1",
      itemId: "item-1",
      delta: "Plan body",
    });

    state = appReducer(state, {
      type: "session/turn/start",
      threadId: "thread-1",
      turnId: "turn-2",
      prompt: "Approve and execute the proposed plan.",
    });

    expect(state.session.turnPlanExplanation).toBeNull();
    expect(state.session.turnPlanDelta).toBe("");
    expect(state.session.planProposalsByTurnId["turn-1"]).toEqual({
      turnId: "turn-1",
      explanation: "Explain the plan",
      markdown: "Plan body",
    });
  });

  it("ignores late live events after turn completion", () => {
    let state = createInitialState();
    state = appReducer(state, {
      type: "session/turn/start",
      threadId: "thread-1",
      turnId: "turn-1",
      prompt: "prompt",
    });
    state = appReducer(state, {
      type: "session/turn/status",
      threadId: "thread-1",
      turnId: "turn-1",
      status: "completed",
      error: null,
    });

    const late = appReducer(state, {
      type: "session/agent/delta",
      threadId: "thread-1",
      turnId: "turn-1",
      delta: "late",
    });
    expect(late).toBe(state);
    expect(late.session.liveAssistantMarkdown).toBe("");
  });

  it("clears plan state when hydrating a thread", () => {
    let state = createInitialState();
    state = appReducer(state, {
      type: "session/turn/start",
      threadId: "thread-1",
      turnId: "turn-1",
      prompt: "prompt",
    });
    state = appReducer(state, {
      type: "session/turn/plan",
      threadId: "thread-1",
      turnId: "turn-1",
      explanation: "explanation",
      steps: [{ step: "A", status: "pending" }],
    });
    state = appReducer(state, {
      type: "session/turn/planDelta",
      threadId: "thread-1",
      turnId: "turn-1",
      itemId: "item-1",
      delta: "delta",
    });
    state = appReducer(state, {
      type: "session/turn/diff",
      threadId: "thread-1",
      turnId: "turn-1",
      diff: "@@",
    });

    const hydrated = appReducer(state, {
      type: "session/thread/hydrate",
      threadId: "thread-2",
      transcript: [],
      toolEvents: [],
      toolItems: [],
    });

    expect(hydrated.session.turnPlanExplanation).toBeNull();
    expect(hydrated.session.turnPlanSteps).toEqual([]);
    expect(hydrated.session.turnPlanDelta).toBe("");
    expect(hydrated.session.turnDiff).toBe("");
  });

  it("tracks approval queue lifecycle", () => {
    const approval = makeCommandApproval("approval-1", "request-1");

    let state = appReducer(createInitialState(), {
      type: "session/approval/enqueue",
      approval,
    });
    expect(state.session.approvals).toHaveLength(1);
    expect(state.session.approvals[0]?.submitted).toBe(false);

    state = appReducer(state, {
      type: "session/approval/submitting",
      approvalId: "approval-1",
      decision: "decline",
    });
    expect(state.session.approvals[0]?.submitting).toBe(true);
    if (state.session.approvals[0]?.kind === "command") {
      expect(state.session.approvals[0].selectedDecision).toBe("decline");
    }

    state = appReducer(state, {
      type: "session/approval/submitted",
      approvalId: "approval-1",
    });
    expect(state.session.approvals[0]?.submitting).toBe(false);
    expect(state.session.approvals[0]?.submitted).toBe(true);

    state = appReducer(state, {
      type: "session/approval/resolved",
      requestId: "request-1",
    });
    expect(state.session.approvals).toHaveLength(0);
  });

  it("annotates tool events with item trace sequencing", () => {
    let state = createInitialState();
    state = appReducer(state, { type: "session/thread", threadId: "thread-1" });
    state = appReducer(state, {
      type: "session/turn/start",
      threadId: "thread-1",
      turnId: "turn-1",
      prompt: "trace tools",
    });

    state = appReducer(state, {
      type: "session/toolEvent/add",
      event: {
        id: "tool-1",
        timestamp: 100,
        lastUpdatedAt: 100,
        kind: "itemStarted",
        threadId: "thread-1",
        turnId: "turn-1",
        itemId: "item-1",
        title: "command: git status",
        detail: "starting",
        itemStatus: "inProgress",
      },
    });
    state = appReducer(state, {
      type: "session/toolEvent/add",
      event: {
        id: "tool-2",
        timestamp: 110,
        kind: "commandOutput",
        threadId: "thread-1",
        turnId: "turn-1",
        itemId: "item-1",
        title: "command output",
        detail: "delta-1",
      },
    });
    state = appReducer(state, {
      type: "session/toolEvent/add",
      event: {
        id: "tool-3",
        timestamp: 120,
        lastUpdatedAt: 120,
        kind: "itemCompleted",
        threadId: "thread-1",
        turnId: "turn-1",
        itemId: "item-1",
        title: "command: git status",
        detail: "failed",
        itemStatus: "failed",
      },
    });

    expect(state.session.toolEvents).toHaveLength(2);
    expect(state.session.toolEvents[0]?.traceId).toBe("thread-1:turn-1:item-1");
    expect(state.session.toolEvents[0]?.tracePhase).toBe("itemCompleted");
    expect(state.session.toolEvents[0]?.traceSequence).toBe(1);
    expect(state.session.toolEvents[0]?.timestamp).toBe(100);
    expect(state.session.toolEvents[0]?.lastUpdatedAt).toBe(120);
    expect(state.session.toolEvents[0]?.itemStatus).toBe("failed");
    expect(state.session.toolEvents[0]?.detail).toBe("failed");
    expect(state.session.toolEvents[1]?.tracePhase).toBe("delta");
    expect(state.session.toolEvents[1]?.traceSequence).toBe(2);
    expect(state.session.toolEvents[1]?.deltaSequence).toBe(1);
  });

  it("builds collab observability structures from collab tool events", () => {
    let state = createInitialState();
    state = appReducer(state, { type: "session/thread", threadId: "thread-1" });
    state = appReducer(state, {
      type: "session/turn/start",
      threadId: "thread-1",
      turnId: "turn-1",
      prompt: "spawn agent",
    });

    state = appReducer(state, {
      type: "session/toolEvent/add",
      event: {
        id: "collab-start",
        timestamp: 200,
        kind: "itemStarted",
        threadId: "thread-1",
        turnId: "turn-1",
        itemId: "item-collab-1",
        title: "collab: spawnAgent",
        detail: "status=inProgress",
        collab: {
          senderThreadId: "thread-1",
          receiverThreadIds: ["thread-2"],
          tool: "spawnAgent",
          status: "inProgress",
          prompt: "investigate flakes",
          agentsStates: {},
        },
      },
    });

    state = appReducer(state, {
      type: "session/toolEvent/add",
      event: {
        id: "collab-complete",
        timestamp: 210,
        kind: "itemCompleted",
        threadId: "thread-1",
        turnId: "turn-1",
        itemId: "item-collab-1",
        title: "collab: spawnAgent",
        detail: "status=completed",
        collab: {
          senderThreadId: "thread-1",
          receiverThreadIds: ["thread-2"],
          tool: "spawnAgent",
          status: "completed",
          prompt: "investigate flakes",
          agentsStates: {
            "thread-2": {
              status: "running",
              message: null,
            },
          },
        },
      },
    });

    expect(state.session.toolEvents).toHaveLength(1);
    expect(state.session.toolEvents[0]?.tracePhase).toBe("itemCompleted");
    expect(state.session.agentsRegistry["thread-2"]).toMatchObject({
      threadId: "thread-2",
      parentThreadId: "thread-1",
      lastTool: "spawnAgent",
      lastCallStatus: "completed",
      lastStatus: "running",
      lastPrompt: "investigate flakes",
    });
    expect(state.session.agentsByParentThread["thread-1"]).toEqual(["thread-2"]);
    expect(state.session.collabLinks["thread-1=>thread-2"]).toMatchObject({
      senderThreadId: "thread-1",
      receiverThreadId: "thread-2",
      lastTool: "spawnAgent",
      lastCallStatus: "completed",
    });
  });

  it("resets active session immediately for new thread action", () => {
    let state = createInitialState();
    state = appReducer(state, {
      type: "session/turn/start",
      threadId: "thread-1",
      turnId: "turn-1",
      prompt: "hello",
    });
    state = appReducer(state, {
      type: "session/toolEvent/add",
      event: {
        id: "evt",
        timestamp: 1,
        kind: "commandOutput",
        threadId: "thread-1",
        turnId: "turn-1",
        itemId: "item-1",
        title: "output",
        detail: "x",
      },
    });
    const next = appReducer(state, {
      type: "session/newThread/reset",
      threadId: "thread-2",
    });
    expect(next.session.threadId).toBe("thread-2");
    expect(next.session.activeTurnId).toBeNull();
    expect(next.session.turnStatus).toBe("idle");
    expect(next.session.transcript).toEqual([]);
    expect(next.session.toolEvents).toEqual([]);
    expect(next.session.approvals).toEqual([]);
  });

  it("tracks git worker request lifecycle with requestId de-dup", () => {
    let state = createInitialState();
    state = appReducer(state, {
      type: "session/git/requestStart",
      method: "synced-branch-state",
      requestId: "req-1",
    });
    expect(state.session.git.requestingByMethod["synced-branch-state"]).toBe(true);

    state = appReducer(state, {
      type: "session/git/requestSuccess",
      method: "synced-branch-state",
      requestId: "req-1",
      value: { localUncommittedDiffStats: { linesAdded: 3, linesRemoved: 1 } },
    });
    expect(state.session.git.lastSyncedBranchState).toEqual({
      localUncommittedDiffStats: { linesAdded: 3, linesRemoved: 1 },
    });

    const ignored = appReducer(state, {
      type: "session/git/requestError",
      method: "synced-branch-state",
      requestId: "stale",
      error: "stale should be ignored",
    });
    expect(ignored).toBe(state);

    state = appReducer(state, {
      type: "session/git/requestEnd",
      method: "synced-branch-state",
      requestId: "req-1",
    });
    expect(state.session.git.requestingByMethod["synced-branch-state"]).toBe(false);
    expect(state.session.git.requestIdsByMethod["synced-branch-state"]).toBeNull();
  });

  it("resets active runtime fields when active thread is closed", () => {
    let state = createInitialState();
    state = appReducer(state, {
      type: "session/thread/upsert",
      thread: {
        id: "thread-1",
        preview: "hello",
        name: "thread 1",
        modelProvider: "openai",
        cwd: "D:/github/codex",
        createdAt: 1,
        updatedAt: 2,
        status: { type: "active", activeFlags: [] },
        archived: false,
        ephemeral: true,
      },
    });
    state = appReducer(state, {
      type: "session/turn/start",
      threadId: "thread-1",
      turnId: "turn-1",
      prompt: "hello",
    });
    state = appReducer(state, {
      type: "session/approval/enqueue",
      approval: makeCommandApproval("approval-1", "request-1"),
    });

    const next = appReducer(state, {
      type: "session/thread/closed",
      threadId: "thread-1",
    });

    expect(next.session.threadId).toBeNull();
    expect(next.session.activeTurnId).toBeNull();
    expect(next.session.turnStatus).toBe("idle");
    expect(next.session.running).toBe(false);
    expect(next.session.approvals).toEqual([]);
    expect(next.session.threads.find((thread) => thread.id === "thread-1")?.status).toEqual({
      type: "notLoaded",
    });
  });

  it("upserts model reroute events by thread+turn", () => {
    let state = createInitialState();
    state = appReducer(state, {
      type: "session/model/rerouted",
      event: {
        threadId: "thread-1",
        turnId: "turn-1",
        fromModel: "deepseek:chat",
        toModel: "anthropic:claude-3-7-sonnet-latest",
        reason: "highRiskCyberActivity",
      },
    });
    expect(state.session.modelReroutes).toHaveLength(1);
    expect(state.session.modelReroutes[0]?.fromModel).toBe("deepseek:chat");

    state = appReducer(state, {
      type: "session/model/rerouted",
      event: {
        threadId: "thread-1",
        turnId: "turn-1",
        fromModel: "deepseek:chat",
        toModel: "openai:gpt-5-mini",
        reason: "highRiskCyberActivity",
      },
    });
    expect(state.session.modelReroutes).toHaveLength(1);
    expect(state.session.modelReroutes[0]?.toModel).toBe("openai:gpt-5-mini");
  });

  it("dismisses model reroute events and clears them on new turns", () => {
    let state = createInitialState();
    state = appReducer(state, {
      type: "session/model/rerouted",
      event: {
        threadId: "thread-1",
        turnId: "turn-1",
        fromModel: "deepseek:chat",
        toModel: "openai:gpt-5-mini",
        reason: "highRiskCyberActivity",
      },
    });

    state = appReducer(state, {
      type: "session/model/rerouted/dismiss",
      threadId: "thread-1",
      turnId: "turn-1",
    });
    expect(state.session.modelReroutes).toEqual([]);

    state = appReducer(state, {
      type: "session/model/rerouted",
      event: {
        threadId: "thread-1",
        turnId: "turn-2",
        fromModel: "deepseek:chat",
        toModel: "openai:gpt-5-mini",
        reason: "highRiskCyberActivity",
      },
    });
    state = appReducer(state, {
      type: "session/turn/start",
      threadId: "thread-1",
      turnId: "turn-3",
      prompt: "continue",
    });
    expect(state.session.modelReroutes).toEqual([]);
  });

  it("tracks runtime activity cards and resets them when starting or hydrating a thread", () => {
    let state = createInitialState();
    state = appReducer(state, {
      type: "session/activity/upsert",
      activity: {
        kind: "dynamicTool",
        id: "activity-1",
        requestId: "req-1",
        timestamp: 10,
        threadId: "thread-1",
        turnId: "turn-1",
        tool: "desktop.execCommand",
        callId: "call-1",
        status: "inProgress",
        argumentsText: '{"command":"echo hi"}',
        outputText: null,
        success: null,
        url: null,
      },
    });
    state = appReducer(state, {
      type: "session/activity/upsert",
      activity: {
        kind: "dynamicTool",
        id: "activity-1",
        requestId: "req-1",
        timestamp: 11,
        threadId: "thread-1",
        turnId: "turn-1",
        tool: "desktop.execCommand",
        callId: "call-1",
        status: "completed",
        argumentsText: '{"command":"echo hi"}',
        outputText: "exitCode: 0",
        success: true,
        url: null,
      },
    });

    expect(state.session.activityCards).toHaveLength(1);
    expect(state.session.activityCards[0]).toMatchObject({
      status: "completed",
      outputText: "exitCode: 0",
    });

    state = appReducer(state, {
      type: "session/activity/dismiss",
      activityId: "activity-1",
    });
    expect(state.session.activityCards).toEqual([]);

    state = appReducer(state, {
      type: "session/activity/upsert",
      activity: {
        kind: "chatgptAuthRefresh",
        id: "activity-refresh",
        requestId: "req-refresh",
        timestamp: 12,
        threadId: null,
        turnId: null,
        status: "completed",
        chatgptAccountId: "workspace-1",
        planType: "plus",
        detail: null,
      },
    });
    state = appReducer(state, {
      type: "session/turn/start",
      threadId: "thread-1",
      turnId: "turn-2",
      prompt: "continue",
    });
    expect(state.session.activityCards).toEqual([]);

    state = appReducer(state, {
      type: "session/activity/upsert",
      activity: {
        kind: "chatgptAuthRefresh",
        id: "activity-refresh-2",
        requestId: "req-refresh-2",
        timestamp: 13,
        threadId: null,
        turnId: null,
        status: "failed",
        chatgptAccountId: "workspace-2",
        planType: null,
        detail: "login expired",
      },
    });
    state = appReducer(state, {
      type: "session/thread/hydrate",
      threadId: "thread-2",
      transcript: [],
      toolEvents: [],
      toolItems: [],
    });
    expect(state.session.activityCards).toEqual([]);
  });
  it("keeps the latest synced git state value even when an older request resolves late", () => {
    let state = createInitialState();
    state = appReducer(state, {
      type: "session/git/requestStart",
      method: "synced-branch-state",
      requestId: "older",
    });
    state = appReducer(state, {
      type: "session/git/requestStart",
      method: "synced-branch-state",
      requestId: "newer",
    });

    const next = appReducer(state, {
      type: "session/git/requestSuccess",
      method: "synced-branch-state",
      requestId: "older",
      value: {
        cwd: "C:/Users/kkk/Desktop/11",
        repositoryInitialized: false,
      },
    });

    expect(next.session.git.lastSyncedBranchState).toEqual({
      cwd: "C:/Users/kkk/Desktop/11",
      repositoryInitialized: false,
    });
    expect(next.session.git.errorByMethod["synced-branch-state"]).toBeNull();
  });
});

