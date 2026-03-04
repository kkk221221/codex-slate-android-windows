import { useEffect } from "react";
import { dispatchSystemLog, handleServerNotification } from "../eventFlow";
import type { AppAction, AppState } from "../appTypes";
import { validateNotificationIngress } from "../protocol/validatedIngress";
import { useApprovalLifecycle, type ApprovalLifecycleApi } from "./useApprovalLifecycle";
import { useThreadLifecycle, type ThreadLifecycleApi } from "./useThreadLifecycle";
import { useTurnLifecycle, type TurnLifecycleApi } from "./useTurnLifecycle";

export interface UseSessionControllerParams {
  state: AppState;
  dispatch: (action: AppAction) => void;
  ready: boolean;
}

export type SessionControllerApi = ThreadLifecycleApi & TurnLifecycleApi & ApprovalLifecycleApi;

export function useSessionController({
  state,
  dispatch,
  ready,
}: UseSessionControllerParams): SessionControllerApi {
  const threadLifecycle = useThreadLifecycle({ state, dispatch, ready });
  const turnLifecycle = useTurnLifecycle({ state, dispatch, ready });
  const approvalLifecycle = useApprovalLifecycle({ state, dispatch, ready });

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
    });
  }, [dispatch, ready, state.session.activeTurnId, state.session.threadId]);

  return {
    ...threadLifecycle,
    ...turnLifecycle,
    ...approvalLifecycle,
  };
}

