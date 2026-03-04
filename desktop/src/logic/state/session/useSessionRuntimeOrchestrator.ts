import { useEffect } from "react";
import type { ConnectionState } from "../appTypes";
import type {
  SessionRuntimeAction,
  SessionRuntimePhase,
} from "../runtime/sessionRuntimeTypes";

export interface UseSessionRuntimeOrchestratorParams {
  connection: ConnectionState;
  threadId: string | null;
  activeTurnId: string | null;
  running: boolean;
  interrupting: boolean;
  runtimePhase: SessionRuntimePhase;
  runtimeDispatch: (action: SessionRuntimeAction) => void;
}

interface RuntimeConnectionParams {
  connection: ConnectionState;
  runtimePhase: SessionRuntimePhase;
  threadId: string | null;
}

interface RuntimeTurnParams {
  runtimePhase: SessionRuntimePhase;
  threadId: string | null;
  activeTurnId: string | null;
  running: boolean;
}

interface RuntimeInterruptParams {
  runtimePhase: SessionRuntimePhase;
  interrupting: boolean;
}

export function resolveRuntimeConnectionAction({
  connection,
  runtimePhase,
  threadId,
}: RuntimeConnectionParams): SessionRuntimeAction | null {
  if (connection === "ready" && runtimePhase === "idle") {
    return {
      type: "runtime/resume/required",
      reason: "connection-ready",
    };
  }
  if (runtimePhase === "needs_resume") {
    return { type: "runtime/resume/start" };
  }
  if (runtimePhase === "resuming" && connection === "ready") {
    return {
      type: "runtime/resume/success",
      threadId,
    };
  }
  if (runtimePhase === "resuming" && connection === "error") {
    return {
      type: "runtime/resume/failure",
      error: "Connection failed during resume.",
    };
  }
  if (connection === "error" && runtimePhase === "resumed") {
    return { type: "runtime/reconnect/start" };
  }
  if (runtimePhase === "reconnecting" && connection === "ready") {
    return { type: "runtime/reconnect/success" };
  }
  if (runtimePhase === "reconnecting" && connection === "error") {
    return {
      type: "runtime/reconnect/failure",
      error: "Connection remained in error during reconnect.",
    };
  }
  return null;
}

export function resolveRuntimeTurnAction({
  runtimePhase,
  threadId,
  activeTurnId,
  running,
}: RuntimeTurnParams): SessionRuntimeAction | null {
  if (running && threadId && activeTurnId && (runtimePhase === "resumed" || runtimePhase === "running")) {
    return {
      type: "runtime/turn/start",
      threadId,
      turnId: activeTurnId,
    };
  }
  if (!running && (runtimePhase === "running" || runtimePhase === "interrupting")) {
    return { type: "runtime/turn/complete" };
  }
  return null;
}

export function resolveRuntimeInterruptAction({
  runtimePhase,
  interrupting,
}: RuntimeInterruptParams): SessionRuntimeAction | null {
  if (interrupting && runtimePhase === "running") {
    return { type: "runtime/interrupt/start" };
  }
  if (!interrupting && runtimePhase === "interrupting") {
    return { type: "runtime/interrupt/complete" };
  }
  return null;
}

export function useSessionRuntimeOrchestrator({
  connection,
  threadId,
  activeTurnId,
  running,
  interrupting,
  runtimePhase,
  runtimeDispatch,
}: UseSessionRuntimeOrchestratorParams): void {
  useEffect(() => {
    const action = resolveRuntimeConnectionAction({
      connection,
      runtimePhase,
      threadId,
    });
    if (action) {
      runtimeDispatch(action);
    }
  }, [connection, runtimeDispatch, runtimePhase, threadId]);

  useEffect(() => {
    const action = resolveRuntimeTurnAction({
      runtimePhase,
      threadId,
      activeTurnId,
      running,
    });
    if (action) {
      runtimeDispatch(action);
    }
  }, [activeTurnId, running, runtimeDispatch, runtimePhase, threadId]);

  useEffect(() => {
    const action = resolveRuntimeInterruptAction({
      runtimePhase,
      interrupting,
    });
    if (action) {
      runtimeDispatch(action);
    }
  }, [interrupting, runtimeDispatch, runtimePhase]);
}

