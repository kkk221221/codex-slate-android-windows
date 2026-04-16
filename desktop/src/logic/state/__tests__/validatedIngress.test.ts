import { describe, expect, it } from "vitest";
import { createInitialState } from "../appReducer";
import { validateNotificationIngress } from "../protocol/validatedIngress";

describe("validateNotificationIngress", () => {
  it("passes a valid notification", () => {
    const state = createInitialState();
    const result = validateNotificationIngress(
      {
        method: "thread/started",
        params: {
          thread: {
            id: "thread-1",
          },
        },
      },
      {
        session: state.session,
      },
    );

    expect(result.accepted).toBe(true);
    if (!result.accepted) {
      throw new Error("Expected ingress to accept valid notification");
    }
    expect(result.notification.method).toBe("thread/started");
  });

  it("rejects malformed notification schema", () => {
    const state = createInitialState();
    const result = validateNotificationIngress(
      {
        method: 123,
        params: {},
      },
      {
        session: state.session,
      },
    );

    expect(result.accepted).toBe(false);
    if (result.accepted) {
      throw new Error("Expected ingress to reject malformed payload");
    }
    expect(result.reason).toBe("schema");
  });

  it("accepts tracked turn-scoped notifications for a background thread", () => {
    const state = createInitialState();
    state.session.threadId = "thread-live";
    state.session.activeTurnId = "turn-live";
    state.session.threadViewsById["thread-old"] = {
      activeTurnId: "turn-old",
      turnStatus: "inProgress",
      running: true,
      error: null,
      interrupting: false,
      steering: false,
      transcript: [],
      liveAssistantMarkdown: "",
      liveReasoningMarkdown: "",
      turnPlanExplanation: null,
      turnPlanSteps: [],
      turnPlanDelta: "",
      turnDiff: "",
      toolEvents: [],
      toolItems: [],
      agentsRegistry: {},
      agentsByParentThread: {},
      collabLinks: {},
      modelReroutes: [],
      activityCards: [],
      approvals: [],
      resolvedApprovalRequests: [],
      allowWritesUnder: [],
      planProposalsByTurnId: {},
    };

    const result = validateNotificationIngress(
      {
        method: "item/plan/delta",
        params: {
          threadId: "thread-old",
          turnId: "turn-old",
          itemId: "item-1",
          delta: "stale",
        },
      },
      {
        session: state.session,
      },
    );

    expect(result.accepted).toBe(true);
  });

  it("rejects orphan turn-scoped notifications for unknown threads", () => {
    const state = createInitialState();
    state.session.threadId = "thread-live";
    state.session.activeTurnId = "turn-live";

    const result = validateNotificationIngress(
      {
        method: "item/plan/delta",
        params: {
          threadId: "thread-old",
          turnId: "turn-old",
          itemId: "item-1",
          delta: "stale",
        },
      },
      {
        session: state.session,
      },
    );

    expect(result.accepted).toBe(false);
    if (result.accepted) {
      throw new Error("Expected ingress to reject orphan payload");
    }
    expect(result.reason).toBe("orphan");
  });
});


