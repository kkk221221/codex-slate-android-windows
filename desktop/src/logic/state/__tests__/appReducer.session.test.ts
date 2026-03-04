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

    expect(state.session.toolEvents).toHaveLength(3);
    expect(state.session.toolEvents[0]?.traceId).toBe("thread-1:turn-1:item-1");
    expect(state.session.toolEvents[0]?.tracePhase).toBe("itemStarted");
    expect(state.session.toolEvents[0]?.traceSequence).toBe(1);
    expect(state.session.toolEvents[1]?.tracePhase).toBe("delta");
    expect(state.session.toolEvents[1]?.traceSequence).toBe(2);
    expect(state.session.toolEvents[1]?.deltaSequence).toBe(1);
    expect(state.session.toolEvents[2]?.tracePhase).toBe("itemCompleted");
    expect(state.session.toolEvents[2]?.traceSequence).toBe(3);
    expect(state.session.toolEvents[2]?.deltaSequence).toBeUndefined();
  });
});

