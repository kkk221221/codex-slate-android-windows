export type RuntimeRole = "owner" | "follower";

export type SessionRuntimePhase =
  | "idle"
  | "needs_resume"
  | "resuming"
  | "resumed"
  | "running"
  | "interrupting"
  | "reconnecting"
  | "error";

export interface SessionRuntimeState {
  phase: SessionRuntimePhase;
  role: RuntimeRole;
  activeThreadId: string | null;
  activeTurnId: string | null;
  reconnectAttempts: number;
  lastError: string | null;
  lastTransitionAt: number;
}

export type SessionRuntimeAction =
  | { type: "runtime/reset" }
  | { type: "runtime/role/set"; role: RuntimeRole }
  | { type: "runtime/thread/activate"; threadId: string | null }
  | { type: "runtime/resume/required"; reason: string }
  | { type: "runtime/resume/start" }
  | { type: "runtime/resume/success"; threadId?: string | null }
  | { type: "runtime/resume/failure"; error: string }
  | { type: "runtime/turn/start"; threadId: string; turnId: string }
  | { type: "runtime/turn/complete" }
  | { type: "runtime/interrupt/start" }
  | { type: "runtime/interrupt/complete" }
  | { type: "runtime/reconnect/start" }
  | { type: "runtime/reconnect/success" }
  | { type: "runtime/reconnect/failure"; error: string };

export function createInitialSessionRuntimeState(): SessionRuntimeState {
  return {
    phase: "idle",
    role: "owner",
    activeThreadId: null,
    activeTurnId: null,
    reconnectAttempts: 0,
    lastError: null,
    lastTransitionAt: Date.now(),
  };
}

