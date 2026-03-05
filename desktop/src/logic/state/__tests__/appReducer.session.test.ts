import { describe, expect, it } from "vitest";
import { appReducer, createInitialState } from "../appReducer";
import type { PendingApprovalRequest } from "../appTypes";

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

describe("appReducer session", () => {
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

    state = appReducer(state, {
      type: "session/toolEvent/add",
      event: {
        id: "tool-1",
        timestamp: 100,
        kind: "itemStarted",
        threadId: "thread-1",
        turnId: "turn-1",
        itemId: "item-1",
        title: "command: git status",
        detail: "starting",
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
        kind: "itemCompleted",
        threadId: "thread-1",
        turnId: "turn-1",
        itemId: "item-1",
        title: "command: git status",
        detail: "done",
      },
    });

    expect(state.session.toolEvents).toHaveLength(2);
    expect(state.session.toolEvents[0]?.traceId).toBe("thread-1:turn-1:item-1");
    expect(state.session.toolEvents[0]?.tracePhase).toBe("itemCompleted");
    expect(state.session.toolEvents[0]?.traceSequence).toBe(1);
    expect(state.session.toolEvents[0]?.detail).toBe("done");
    expect(state.session.toolEvents[1]?.tracePhase).toBe("delta");
    expect(state.session.toolEvents[1]?.traceSequence).toBe(2);
    expect(state.session.toolEvents[1]?.deltaSequence).toBe(1);
  });

  it("builds collab observability structures from collab tool events", () => {
    let state = createInitialState();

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
});

