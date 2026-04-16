import { useCallback, useEffect, useMemo } from "react";
import { dispatchSystemLog, handleServerNotification, parseErrorMessage } from "../eventFlow";
import type {
  AppAction,
  AppState,
  SessionPanelTab,
  SessionTurnStartDraft,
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
  setGitPanelOpen: (open: boolean) => void;
  selectPanelTab: (tab: SessionPanelTab) => void;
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

  const setGitPanelOpen = useCallback((open: boolean) => {
    dispatch({ type: "session/gitPanel/open", open });
  }, [dispatch]);

  const selectPanelTab = useCallback((tab: SessionPanelTab) => {
    dispatch({ type: "session/panel/tab", tab });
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
          threadViewsById: state.session.threadViewsById,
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

      if (ingress.notification.method === "account/login/completed" && ingress.notification.params.success) {
        void (async () => {
          dispatch({ type: "settings/account/load/start" });
          dispatch({ type: "settings/account/rateLimits/load/start" });
          try {
            const [accountResponse, rateLimitsResponse] = await Promise.all([
              window.codex.readAccount({ refreshToken: false }),
              window.codex.readAccountRateLimits(),
            ]);
            dispatch({
              type: "settings/account/load/success",
              account: accountResponse.account,
              requiresOpenaiAuth: accountResponse.requiresOpenaiAuth,
            });
            dispatch({
              type: "settings/account/rateLimits/load/success",
              rateLimits: rateLimitsResponse.rateLimits,
              rateLimitsByLimitId: Object.fromEntries(
                Object.entries(rateLimitsResponse.rateLimitsByLimitId ?? {}).filter(
                  (entry): entry is [string, typeof rateLimitsResponse.rateLimits] => entry[1] !== undefined,
                ),
              ),
            });
          } catch (error) {
            const parsed = parseErrorMessage(error);
            dispatch({
              type: "settings/account/load/error",
              error: parsed,
            });
            dispatch({
              type: "settings/account/rateLimits/load/error",
              error: parsed,
            });
          }
        })();
      }
    });
  }, [dispatch, ready, state.session.activeTurnId, state.session.threadId, state.session.threadViewsById]);

  return useMemo(
    () => ({
      ...threadLifecycle,
      ...turnLifecycle,
      ...approvalLifecycle,
      ...gitWorkerLifecycle,
      updateTurnStartDraft,
      resetTurnStartDraft,
      setPanelOpen,
      setGitPanelOpen,
      selectPanelTab,
    }),
    [
      approvalLifecycle,
      gitWorkerLifecycle,
      resetTurnStartDraft,
      selectPanelTab,
      setGitPanelOpen,
      setPanelOpen,
      threadLifecycle,
      turnLifecycle,
      updateTurnStartDraft,
    ],
  );
}
