import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi, type Mock } from "vitest";
import type { SessionRuntimeAction } from "../runtime/sessionRuntimeTypes";
import {
  useSessionRuntimeOrchestrator,
  type UseSessionRuntimeOrchestratorParams,
} from "../../ui/session/useSessionRuntimeOrchestrator";

function getDispatchedActions(
  runtimeDispatch: Mock<(action: SessionRuntimeAction) => void>,
): SessionRuntimeAction[] {
  return runtimeDispatch.mock.calls.map(([action]) => action);
}

function createProps(overrides: Partial<UseSessionRuntimeOrchestratorParams>): {
  props: UseSessionRuntimeOrchestratorParams;
  runtimeDispatch: Mock<(action: SessionRuntimeAction) => void>;
} {
  const runtimeDispatch = vi.fn<(action: SessionRuntimeAction) => void>();
  return {
    props: {
      connection: "ready",
      threadId: "thread-1",
      activeTurnId: "turn-1",
      running: false,
      interrupting: false,
      runtimePhase: "resumed",
      runtimeDispatch,
      ...overrides,
    },
    runtimeDispatch,
  };
}

describe("useSessionRuntimeOrchestrator", () => {
  it("drives resume lifecycle when connection is ready", () => {
    const { props, runtimeDispatch } = createProps({
      connection: "ready",
      runtimePhase: "idle",
      activeTurnId: null,
    });
    const hook = renderHook((hookProps: UseSessionRuntimeOrchestratorParams) =>
      useSessionRuntimeOrchestrator(hookProps), { initialProps: props });

    expect(getDispatchedActions(runtimeDispatch)).toContainEqual({
      type: "runtime/resume/required",
      reason: "connection-ready",
    });

    runtimeDispatch.mockClear();
    hook.rerender({
      ...props,
      runtimePhase: "needs_resume",
    });
    expect(getDispatchedActions(runtimeDispatch)).toContainEqual({
      type: "runtime/resume/start",
    });

    runtimeDispatch.mockClear();
    hook.rerender({
      ...props,
      runtimePhase: "resuming",
    });
    expect(getDispatchedActions(runtimeDispatch)).toContainEqual({
      type: "runtime/resume/success",
      threadId: "thread-1",
    });
  });

  it("handles reconnect success and failure branches explicitly", () => {
    const { props, runtimeDispatch } = createProps({
      connection: "error",
      runtimePhase: "resumed",
      activeTurnId: null,
    });
    const hook = renderHook((hookProps: UseSessionRuntimeOrchestratorParams) =>
      useSessionRuntimeOrchestrator(hookProps), { initialProps: props });

    expect(getDispatchedActions(runtimeDispatch)).toContainEqual({
      type: "runtime/reconnect/start",
    });

    runtimeDispatch.mockClear();
    hook.rerender({
      ...props,
      connection: "ready",
      runtimePhase: "reconnecting",
    });
    expect(getDispatchedActions(runtimeDispatch)).toContainEqual({
      type: "runtime/reconnect/success",
    });

    runtimeDispatch.mockClear();
    hook.rerender({
      ...props,
      connection: "error",
      runtimePhase: "reconnecting",
    });
    expect(getDispatchedActions(runtimeDispatch)).toContainEqual({
      type: "runtime/reconnect/failure",
      error: "Connection remained in error during reconnect.",
    });
  });

  it("converges interrupt and turn branches back to completion actions", () => {
    const { props, runtimeDispatch } = createProps({
      runtimePhase: "running",
      running: true,
      interrupting: true,
      activeTurnId: "turn-1",
    });
    const hook = renderHook((hookProps: UseSessionRuntimeOrchestratorParams) =>
      useSessionRuntimeOrchestrator(hookProps), { initialProps: props });

    expect(getDispatchedActions(runtimeDispatch)).toContainEqual({
      type: "runtime/turn/start",
      threadId: "thread-1",
      turnId: "turn-1",
    });
    expect(getDispatchedActions(runtimeDispatch)).toContainEqual({
      type: "runtime/interrupt/start",
    });

    runtimeDispatch.mockClear();
    hook.rerender({
      ...props,
      runtimePhase: "interrupting",
      running: false,
      interrupting: false,
    });
    expect(getDispatchedActions(runtimeDispatch)).toContainEqual({
      type: "runtime/turn/complete",
    });
    expect(getDispatchedActions(runtimeDispatch)).toContainEqual({
      type: "runtime/interrupt/complete",
    });
  });
});
