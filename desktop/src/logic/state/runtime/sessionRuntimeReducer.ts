import {
  createInitialSessionRuntimeState,
  type SessionRuntimeAction,
  type SessionRuntimePhase,
  type SessionRuntimeState,
} from "./sessionRuntimeTypes";

function transition(state: SessionRuntimeState, phase: SessionRuntimePhase): SessionRuntimeState {
  return {
    ...state,
    phase,
    lastTransitionAt: Date.now(),
  };
}

function withError(state: SessionRuntimeState, error: string): SessionRuntimeState {
  return {
    ...transition(state, "error"),
    lastError: error,
    activeTurnId: null,
  };
}

export function sessionRuntimeReducer(
  state: SessionRuntimeState,
  action: SessionRuntimeAction,
): SessionRuntimeState {
  switch (action.type) {
    case "runtime/reset":
      return createInitialSessionRuntimeState();
    case "runtime/role/set":
      return {
        ...state,
        role: action.role,
      };
    case "runtime/thread/activate":
      if (state.activeThreadId === action.threadId) {
        return state;
      }
      return {
        ...state,
        activeThreadId: action.threadId,
      };
    case "runtime/resume/required":
      if (state.phase === "running" || state.phase === "interrupting") {
        return state;
      }
      return {
        ...transition(state, "needs_resume"),
        lastError: state.lastError ?? action.reason,
      };
    case "runtime/resume/start":
      if (state.phase !== "needs_resume" && state.phase !== "reconnecting") {
        return state;
      }
      return transition(state, "resuming");
    case "runtime/resume/success":
      return {
        ...transition(state, "resumed"),
        activeThreadId: action.threadId ?? state.activeThreadId,
        activeTurnId: null,
        lastError: null,
      };
    case "runtime/resume/failure":
      return withError(state, action.error);
    case "runtime/turn/start":
      if (state.role === "follower") {
        return state;
      }
      if (
        state.phase === "running" &&
        state.activeThreadId === action.threadId &&
        state.activeTurnId === action.turnId
      ) {
        return state;
      }
      if (state.phase !== "resumed" && state.phase !== "running") {
        return state;
      }
      return {
        ...transition(state, "running"),
        activeThreadId: action.threadId,
        activeTurnId: action.turnId,
        lastError: null,
      };
    case "runtime/turn/complete":
      if (state.phase !== "running" && state.phase !== "interrupting") {
        return state;
      }
      return {
        ...transition(state, "resumed"),
        activeTurnId: null,
      };
    case "runtime/interrupt/start":
      if (state.role === "follower" || state.phase !== "running") {
        return state;
      }
      return transition(state, "interrupting");
    case "runtime/interrupt/complete":
      if (state.phase !== "interrupting") {
        return state;
      }
      return {
        ...transition(state, "resumed"),
        activeTurnId: null,
      };
    case "runtime/reconnect/start":
      return {
        ...transition(state, "reconnecting"),
        reconnectAttempts: state.reconnectAttempts + 1,
      };
    case "runtime/reconnect/success":
      return {
        ...transition(state, "needs_resume"),
        lastError: null,
      };
    case "runtime/reconnect/failure":
      return withError(state, action.error);
    default:
      return state;
  }
}

