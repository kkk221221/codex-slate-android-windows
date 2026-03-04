import { describe, expect, it } from "vitest";
import { sessionRuntimeReducer } from "../runtime/sessionRuntimeReducer";
import { createInitialSessionRuntimeState } from "../runtime/sessionRuntimeTypes";

describe("sessionRuntimeReducer", () => {
  it("runs resume lifecycle from idle to resumed", () => {
    const initial = createInitialSessionRuntimeState();
    const needsResume = sessionRuntimeReducer(initial, {
      type: "runtime/resume/required",
      reason: "connection-ready",
    });
    const resuming = sessionRuntimeReducer(needsResume, { type: "runtime/resume/start" });
    const resumed = sessionRuntimeReducer(resuming, {
      type: "runtime/resume/success",
      threadId: "thread-1",
    });

    expect(needsResume.phase).toBe("needs_resume");
    expect(resuming.phase).toBe("resuming");
    expect(resumed.phase).toBe("resumed");
    expect(resumed.activeThreadId).toBe("thread-1");
  });

  it("prevents follower from starting turn", () => {
    const initial = createInitialSessionRuntimeState();
    const follower = sessionRuntimeReducer(initial, { type: "runtime/role/set", role: "follower" });
    const resumed = sessionRuntimeReducer(follower, {
      type: "runtime/resume/success",
      threadId: "thread-1",
    });
    const runningAttempt = sessionRuntimeReducer(resumed, {
      type: "runtime/turn/start",
      threadId: "thread-1",
      turnId: "turn-1",
    });

    expect(runningAttempt.phase).toBe("resumed");
    expect(runningAttempt.activeTurnId).toBe(null);
  });

  it("moves running turn to resumed after completion", () => {
    const initial = createInitialSessionRuntimeState();
    const resumed = sessionRuntimeReducer(initial, {
      type: "runtime/resume/success",
      threadId: "thread-1",
    });
    const running = sessionRuntimeReducer(resumed, {
      type: "runtime/turn/start",
      threadId: "thread-1",
      turnId: "turn-1",
    });
    const completed = sessionRuntimeReducer(running, { type: "runtime/turn/complete" });

    expect(running.phase).toBe("running");
    expect(completed.phase).toBe("resumed");
    expect(completed.activeTurnId).toBe(null);
  });
});

