import { describe, expect, it } from "vitest";
import { sessionRuntimeReducer } from "../../src/renderer/src/state/runtime/sessionRuntimeReducer";
import { createInitialSessionRuntimeState } from "../../src/renderer/src/state/runtime/sessionRuntimeTypes";
import {
  resolveRuntimeConnectionAction,
  resolveRuntimeInterruptAction,
  resolveRuntimeTurnAction,
} from "../../src/renderer/src/state/session/useSessionRuntimeOrchestrator";

describe("integration-lite recovery flows", () => {
  it("recovers from reconnect flow to resumed state", () => {
    let runtime = createInitialSessionRuntimeState();
    runtime = sessionRuntimeReducer(runtime, {
      type: "runtime/resume/required",
      reason: "connection-ready",
    });
    runtime = sessionRuntimeReducer(runtime, { type: "runtime/resume/start" });
    runtime = sessionRuntimeReducer(runtime, {
      type: "runtime/resume/success",
      threadId: "thread-1",
    });

    const reconnectStart = resolveRuntimeConnectionAction({
      connection: "error",
      runtimePhase: runtime.phase,
      threadId: "thread-1",
    });
    expect(reconnectStart).toEqual({ type: "runtime/reconnect/start" });
    if (reconnectStart) {
      runtime = sessionRuntimeReducer(runtime, reconnectStart);
    }
    expect(runtime.phase).toBe("reconnecting");

    const reconnectReady = resolveRuntimeConnectionAction({
      connection: "ready",
      runtimePhase: runtime.phase,
      threadId: "thread-1",
    });
    expect(reconnectReady).toEqual({ type: "runtime/reconnect/success" });
    if (reconnectReady) {
      runtime = sessionRuntimeReducer(runtime, reconnectReady);
    }
    expect(runtime.phase).toBe("needs_resume");

    runtime = sessionRuntimeReducer(runtime, { type: "runtime/resume/start" });
    runtime = sessionRuntimeReducer(runtime, {
      type: "runtime/resume/success",
      threadId: "thread-1",
    });
    expect(runtime.phase).toBe("resumed");
  });

  it("recovers from interrupt flow back to resumed", () => {
    let runtime = createInitialSessionRuntimeState();
    runtime = sessionRuntimeReducer(runtime, {
      type: "runtime/resume/required",
      reason: "connection-ready",
    });
    runtime = sessionRuntimeReducer(runtime, { type: "runtime/resume/start" });
    runtime = sessionRuntimeReducer(runtime, {
      type: "runtime/resume/success",
      threadId: "thread-1",
    });

    const startTurn = resolveRuntimeTurnAction({
      runtimePhase: runtime.phase,
      threadId: "thread-1",
      activeTurnId: "turn-1",
      running: true,
    });
    expect(startTurn).toEqual({
      type: "runtime/turn/start",
      threadId: "thread-1",
      turnId: "turn-1",
    });
    if (startTurn) {
      runtime = sessionRuntimeReducer(runtime, startTurn);
    }
    expect(runtime.phase).toBe("running");

    const startInterrupt = resolveRuntimeInterruptAction({
      runtimePhase: runtime.phase,
      interrupting: true,
    });
    expect(startInterrupt).toEqual({ type: "runtime/interrupt/start" });
    if (startInterrupt) {
      runtime = sessionRuntimeReducer(runtime, startInterrupt);
    }
    expect(runtime.phase).toBe("interrupting");

    const completeInterrupt = resolveRuntimeInterruptAction({
      runtimePhase: runtime.phase,
      interrupting: false,
    });
    expect(completeInterrupt).toEqual({ type: "runtime/interrupt/complete" });
    if (completeInterrupt) {
      runtime = sessionRuntimeReducer(runtime, completeInterrupt);
    }
    expect(runtime.phase).toBe("resumed");
    expect(runtime.activeTurnId).toBeNull();
  });
});
