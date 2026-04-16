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
  readStableMetadata: (cwd: string) => Promise<unknown>;
  initializeRepository: (cwd: string) => Promise<unknown>;
  readCommitDialogState: (cwd: string) => Promise<unknown>;
  refreshSyncedBranchState: (cwd: string) => Promise<unknown>;
  commitChanges: (params: {
    cwd: string;
    message: string;
    includeUnstaged?: boolean;
    commitAttribution?: { name?: string; email?: string };
  }) => Promise<unknown>;
  pushChanges: (params: { cwd: string; remoteName?: string }) => Promise<unknown>;
  createPullRequest: (params: {
    cwd: string;
    title: string;
    body?: string;
    baseBranch?: string | null;
  }) => Promise<unknown>;
  createWorktree: (params: Record<string, unknown>) => Promise<unknown>;
}

function isBrowserDevWithoutElectronBridge() {
  return import.meta.env.DEV && !(window as unknown as { electronBridge?: unknown }).electronBridge;
}

function mockGitWorkerResult(method: string, params?: unknown): unknown {
  const record =
    params && typeof params === "object" && !Array.isArray(params)
      ? (params as Record<string, unknown>)
      : {};
  switch (method) {
    case "synced-branch-state":
      return {
        cwd: typeof record.cwd === "string" ? record.cwd : "workspace",
        repositoryInitialized: true,
        branch: "main",
        localUncommittedDiffStats: {
          linesAdded: 2,
          linesRemoved: 1,
        },
      };
    case "stable-metadata":
      return {
        cwd: typeof record.cwd === "string" ? record.cwd : "workspace",
        isGitRepository: true,
        root: typeof record.cwd === "string" ? record.cwd : "workspace",
        branch: "main",
      };
    case "commit":
      return {
        ok: true,
        message: typeof record.message === "string" ? record.message : "chore: update",
      };
    case "commit-dialog-state":
      return {
        repositoryInitialized: true,
        repositoryRoot: typeof record.cwd === "string" ? record.cwd : "D:/github/codex/codex-full",
        branchName: "main",
        allChanges: {
          filesChanged: 3,
          linesAdded: 3,
          linesRemoved: 1,
        },
        stagedChanges: {
          filesChanged: 1,
          linesAdded: 1,
          linesRemoved: 0,
        },
        stagedFiles: 1,
        unstagedFiles: 1,
        untrackedFiles: 1,
        hasChanges: true,
        hasStagedChanges: true,
        push: {
          available: true,
          reason: null,
          upstreamBranch: "origin/main",
        },
        createPullRequest: {
          available: false,
          reason: "Requires GitHub CLI.",
          repositoryLabel: null,
        },
      };
    case "staged-and-unstaged-changes":
      return {
        stagedChanges: {
          type: "success",
          unifiedDiff: [
            "diff --git a/src/staged.ts b/src/staged.ts",
            "index 1111111..2222222 100644",
            "--- a/src/staged.ts",
            "+++ b/src/staged.ts",
            "@@ -1 +1,2 @@",
            " export const staged = true;",
            "+export const stagedOnly = true;",
          ].join("\n"),
        },
        unstagedChanges: {
          type: "success",
          unifiedDiff: [
            "diff --git a/src/unstaged.ts b/src/unstaged.ts",
            "index 3333333..4444444 100644",
            "--- a/src/unstaged.ts",
            "+++ b/src/unstaged.ts",
            "@@ -1 +1 @@",
            "-export const value = 'before';",
            "+export const value = 'after';",
          ].join("\n"),
        },
      };
    case "untracked-changes":
      return {
        untrackedChanges: {
          type: "success",
          unifiedDiff: [
            "diff --git a/src/new-file.ts b/src/new-file.ts",
            "new file mode 100644",
            "index 0000000..5555555",
            "--- /dev/null",
            "+++ b/src/new-file.ts",
            "@@ -0,0 +1 @@",
            "+export const untracked = true;",
          ].join("\n"),
        },
      };
    case "branch-changes":
      return {
        branchChanges: {
          type: "success",
          unifiedDiff: [
            "diff --git a/src/demo.ts b/src/demo.ts",
            "index 1111111..2222222 100644",
            "--- a/src/demo.ts",
            "+++ b/src/demo.ts",
            "@@ -1 +1,2 @@",
            " export const demo = true;",
            "+export const branchOnly = true;",
          ].join("\n"),
        },
        baseBranch: "origin/main",
        branch: "main",
      };
    case "push":
      return {
        status: "success",
      };
    case "stage-changes":
    case "unstage-changes":
    case "restore-changes":
      return {
        status: "success",
      };
    case "git-init-repo":
      return {
        status: "success",
      };
    case "create-pull-request":
      return {
        status: "success",
        message: "https://github.com/example/repo/pull/123",
      };
    case "create-worktree":
      return {
        ok: true,
        path:
          typeof record.cwd === "string"
            ? `${record.cwd}-worktree`
            : "D:/github/codex/codex-full-worktree",
      };
    default:
      return { ok: true };
  }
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
    if (isBrowserDevWithoutElectronBridge()) {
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
    const browserDevFallback = isBrowserDevWithoutElectronBridge();
    if (!client) {
      if (!browserDevFallback) {
        throw new Error("Git worker client unavailable");
      }
    }

    const requestId = newRequestId(method);
    dispatch({ type: "session/git/requestStart", method, requestId });
    try {
      const value = client
        ? await client.request(requestId, method, params)
        : mockGitWorkerResult(method, params);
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

  const readStableMetadata = useCallback(async (cwd: string) => {
    return await runGitMethod("stable-metadata", { cwd });
  }, [runGitMethod]);

  const initializeRepository = useCallback(async (cwd: string) => {
    return await runGitMethod("git-init-repo", { cwd });
  }, [runGitMethod]);

  const readCommitDialogState = useCallback(async (cwd: string) => {
    return await runGitMethod("commit-dialog-state", { cwd });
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

  const pushChanges = useCallback(async (params: { cwd: string; remoteName?: string }) => {
    return await runGitMethod("push", params);
  }, [runGitMethod]);

  const createPullRequest = useCallback(async (params: {
    cwd: string;
    title: string;
    body?: string;
    baseBranch?: string | null;
  }) => {
    return await runGitMethod("create-pull-request", params);
  }, [runGitMethod]);

  return {
    runGitMethod,
    readStableMetadata,
    initializeRepository,
    readCommitDialogState,
    refreshSyncedBranchState,
    commitChanges,
    pushChanges,
    createPullRequest,
    createWorktree,
  };
}
