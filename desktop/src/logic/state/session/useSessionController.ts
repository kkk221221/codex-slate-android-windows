import { useCallback, useEffect } from "react";
import { dispatchSystemLog, handleServerNotification, parseErrorMessage } from "../eventFlow";
import type {
  AppAction,
  AppState,
  SessionPanelTab,
  SessionTurnStartDraft,
  UnsupportedSessionCapability,
} from "../appTypes";
import { validateNotificationIngress } from "../protocol/validatedIngress";
import { useApprovalLifecycle, type ApprovalLifecycleApi } from "./useApprovalLifecycle";
import { useGitWorker, type GitWorkerLifecycleApi } from "./useGitWorker";
import { useThreadLifecycle, type ThreadLifecycleApi } from "./useThreadLifecycle";
import { useTurnLifecycle, type TurnLifecycleApi } from "./useTurnLifecycle";

export interface UseSessionControllerParams {
  state: AppState;
  dispatch: (action: AppAction) => void;
  ready: boolean;
}

export interface SessionUiStateApi {
  updateTurnStartDraft: (patch: Partial<SessionTurnStartDraft>) => void;
  resetTurnStartDraft: () => void;
  setPanelOpen: (open: boolean) => void;
  selectPanelTab: (tab: SessionPanelTab) => void;
  failClosedCapability: (capability: UnsupportedSessionCapability, reason: string) => void;
}

export type SessionControllerApi = ThreadLifecycleApi &
  TurnLifecycleApi &
  ApprovalLifecycleApi &
  GitWorkerLifecycleApi &
  SessionUiStateApi;

export function useSessionController({
  state,
  dispatch,
  ready,
}: UseSessionControllerParams): SessionControllerApi {
  const threadLifecycle = useThreadLifecycle({ state, dispatch, ready });
  const turnLifecycle = useTurnLifecycle({ state, dispatch, ready });
  const approvalLifecycle = useApprovalLifecycle({ state, dispatch, ready });
  const gitWorkerLifecycle = useGitWorker({ dispatch, ready });

  const updateTurnStartDraft = useCallback((patch: Partial<SessionTurnStartDraft>) => {
    dispatch({ type: "session/startDraft/update", patch });
  }, [dispatch]);

  const resetTurnStartDraft = useCallback(() => {
    dispatch({ type: "session/startDraft/reset" });
  }, [dispatch]);

  const setPanelOpen = useCallback((open: boolean) => {
    dispatch({ type: "session/panel/open", open });
  }, [dispatch]);

  const selectPanelTab = useCallback((tab: SessionPanelTab) => {
    dispatch({ type: "session/panel/tab", tab });
  }, [dispatch]);

  const failClosedCapability = useCallback((capability: UnsupportedSessionCapability, reason: string) => {
    dispatch({
      type: "session/capability/failClosed",
      capability,
      reason,
    });
  }, [dispatch]);

  useEffect(() => {
    if (!ready) {
      return;
    }

    return window.codex.onNotification((rawNotification) => {
      const ingress = validateNotificationIngress(rawNotification, {
        session: {
          threadId: state.session.threadId,
          activeTurnId: state.session.activeTurnId,
        },
      });

      if (!ingress.accepted) {
        dispatchSystemLog(
          dispatch,
          "Ingress notification dropped",
          `reason=${ingress.reason}; detail=${ingress.detail}`,
        );
        return;
      }

      handleServerNotification(ingress.notification, dispatch);
      if (ingress.notification.method === "mcpServer/oauthLogin/completed") {
        void (async () => {
          dispatch({ type: "settings/mcp/load/start" });
          try {
            const response = await window.codex.listMcpServerStatus({ limit: 100 });
            dispatch({
              type: "settings/mcp/load/success",
              servers: response.data,
              nextCursor: response.nextCursor,
              append: false,
            });
          } catch (error) {
            dispatch({
              type: "settings/mcp/load/error",
              error: parseErrorMessage(error),
            });
          }
        })();
      }
    });
  }, [dispatch, ready, state.session.activeTurnId, state.session.threadId]);

  return {
    ...threadLifecycle,
    ...turnLifecycle,
    ...approvalLifecycle,
    ...gitWorkerLifecycle,
    updateTurnStartDraft,
    resetTurnStartDraft,
    setPanelOpen,
    selectPanelTab,
    failClosedCapability,
  };
}
