import { useCallback, useEffect, useRef } from "react";
import { parseErrorMessage } from "../eventFlow";
import type { AppAction } from "../appTypes";
import { GitWorkerClient } from "./gitWorker/client";

export interface UseGitWorkerParams {
  dispatch: (action: AppAction) => void;
  ready: boolean;
}

export interface GitWorkerLifecycleApi {
  runGitMethod: (method: string, params?: unknown) => Promise<unknown>;
  refreshSyncedBranchState: (cwd: string) => Promise<unknown>;
  commitChanges: (params: {
    cwd: string;
    message: string;
    includeUnstaged?: boolean;
    commitAttribution?: { name?: string; email?: string };
  }) => Promise<unknown>;
  createWorktree: (params: Record<string, unknown>) => Promise<unknown>;
}

function newRequestId(method: string): string {
  return `git-${method}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function useGitWorker({ dispatch, ready }: UseGitWorkerParams): GitWorkerLifecycleApi {
  const clientRef = useRef<GitWorkerClient | null>(null);

  useEffect(() => {
    if (!ready) {
      return;
    }
    if (!clientRef.current) {
      try {
        clientRef.current = new GitWorkerClient();
      } catch (error) {
        dispatch({
          type: "session/error",
          error: parseErrorMessage(error),
        });
      }
    }
    return () => {
      clientRef.current?.dispose();
      clientRef.current = null;
    };
  }, [dispatch, ready]);

  const runGitMethod = useCallback(async (method: string, params?: unknown) => {
    if (!ready) {
      throw new Error("Git worker is not ready");
    }
    const client = clientRef.current;
    if (!client) {
      throw new Error("Git worker client unavailable");
    }

    const requestId = newRequestId(method);
    dispatch({ type: "session/git/requestStart", method, requestId });
    try {
      const value = await client.request(requestId, method, params);
      dispatch({ type: "session/git/requestSuccess", method, requestId, value });
      return value;
    } catch (error) {
      const parsed = parseErrorMessage(error);
      dispatch({ type: "session/git/requestError", method, requestId, error: parsed });
      throw error;
    } finally {
      dispatch({ type: "session/git/requestEnd", method, requestId });
    }
  }, [dispatch, ready]);

  const refreshSyncedBranchState = useCallback(async (cwd: string) => {
    return await runGitMethod("synced-branch-state", { cwd });
  }, [runGitMethod]);

  const commitChanges = useCallback(async (params: {
    cwd: string;
    message: string;
    includeUnstaged?: boolean;
    commitAttribution?: { name?: string; email?: string };
  }) => {
    return await runGitMethod("commit", params);
  }, [runGitMethod]);

  const createWorktree = useCallback(async (params: Record<string, unknown>) => {
    return await runGitMethod("create-worktree", params);
  }, [runGitMethod]);

  return {
    runGitMethod,
    refreshSyncedBranchState,
    commitChanges,
    createWorktree,
  };
}
