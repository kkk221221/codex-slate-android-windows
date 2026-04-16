import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import type { CollaborationMode } from "../protocol/CollaborationMode";
import type { ReasoningEffort } from "../protocol/ReasoningEffort";
import type { AskForApproval } from "../protocol/v2/AskForApproval";
import type { SandboxPolicy } from "../protocol/v2/SandboxPolicy";
import type { ResolvedAppearanceMode } from "../shared/appearance";
import type { BrowserHostCommand, BrowserHostState } from "../shared/browserHost";
import {
  type ApprovalDecisionInput,
  AppStoreProvider,
  dispatchSystemLog,
  parseErrorMessage,
  type ToolInputApprovalRequest,
  useAppStore,
  useSettingsController,
  useSessionController,
} from "../logic";
import { SessionApprovals } from "./components/session/SessionApprovals";
import { SessionComposer } from "./components/session/SessionComposer";
import { SessionExecutionPlan } from "./components/session/SessionExecutionPlan";
import { SessionGitPanel } from "./components/session/SessionGitPanel";
import { SessionIcon } from "./components/session/SessionIcon";
import { SessionNewThreadView } from "./components/session/SessionNewThreadView";
import { SessionRightPanel } from "./components/session/SessionRightPanel";
import { SessionRuntimeCards } from "./components/session/SessionRuntimeCards";
import { SessionSidebar } from "./components/session/SessionSidebar";
import { SessionSkillsView } from "./components/session/SessionSkillsView";
import { SessionToolInputWizard } from "./components/session/SessionToolInputWizard";
import { SessionToolbar } from "./components/session/SessionToolbar";
import { SessionTranscript } from "./components/session/SessionTranscript";
import {
  clampSessionSidebarWidth,
  persistSessionSidebarLayout,
  readSessionSidebarLayout,
  SESSION_SIDEBAR_COLLAPSED_WIDTH,
  SESSION_SIDEBAR_DEFAULT_WIDTH,
  SESSION_SIDEBAR_EXPAND_THRESHOLD,
} from "./components/session/sidebarLayout";
import {
  clampSessionRightPanelWidth,
  persistSessionRightPanelWidth,
  readSessionRightPanelWidth,
  SESSION_RIGHT_PANEL_DEFAULT_WIDTH,
  SESSION_RIGHT_PANEL_MAX_WIDTH,
  SESSION_RIGHT_PANEL_MIN_WIDTH,
} from "./components/session/rightPanelLayout";
import { persistPinnedThreadIds, readPinnedThreadIds } from "./components/session/threadPinPrefs";
import {
  ConfirmStopTurnCard,
} from "./components/session/SystemCards";
import { ModalDialog } from "./components/shared/ModalDialog";
import { WindowChrome } from "./components/shared/WindowChrome";
import { SettingsScreen } from "./components/settings/SettingsScreen";
import { ensureDevCodexStub } from "./devCodexStub";
import {
  applyAppearanceToRoot,
  getSystemAppearanceMode,
  watchSystemAppearance,
} from "./theme/appearanceRoot";
import { bootstrapWindowsSandbox } from "./windowsSandboxBootstrap";
import { normalizeWorkspacePath, resolveThreadProjectId } from "../logic/state/session/workspaceProjects";

const CLIENT_INFO = {
  name: "codex-full",
  title: "Codex Full",
  version: "0.1.0",
} as const;

const INIT_MAX_ATTEMPTS = 3;
const INIT_RETRY_DELAY_MS = 1_500;
const MCP_BUILD_VIA_CHAT_PROMPT =
  "Help me add an MCP server to this project. I need the config shape, auth requirements, and the exact config edits.";
const AUTOMATION_CHAT_PROMPT =
  "Help me create an automation for this workspace. Ask for schedule, scope, and output if needed, then propose it using the app's automation format.";
const APPROVE_AND_EXECUTE_PLAN_PROMPT = "Approve and execute the proposed plan.";
const FULL_ACCESS_APPROVAL_POLICY: AskForApproval = "never";
const FULL_ACCESS_SANDBOX_POLICY: SandboxPolicy = { type: "dangerFullAccess" };

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}

function extractDiffStats(value: unknown): { added: number; removed: number } {
  const record = asRecord(value);
  if (!record) {
    return { added: 0, removed: 0 };
  }
  const statsRecord = asRecord(record.localUncommittedDiffStats);
  if (!statsRecord) {
    return { added: 0, removed: 0 };
  }
  const rawAdded = statsRecord.linesAdded;
  const rawRemoved = statsRecord.linesRemoved;
  const added = typeof rawAdded === "number" && Number.isFinite(rawAdded) ? rawAdded : 0;
  const removed = typeof rawRemoved === "number" && Number.isFinite(rawRemoved) ? rawRemoved : 0;
  return { added, removed };
}

function extractGitStateCwd(value: unknown): string | null {
  const record = asRecord(value);
  return asNullableString(record?.cwd);
}

function sameWorkspacePath(left: string | null, right: string | null): boolean {
  if (!left || !right) {
    return false;
  }
  return normalizeWorkspacePath(left) === normalizeWorkspacePath(right);
}

type CommitNextStep = "commit" | "commitAndPush" | "commitAndCreatePr";
type CommitRecoveryAction = "push" | "pushAndCreatePr" | "createPr";

interface CommitChangeStats {
  filesChanged: number;
  linesAdded: number;
  linesRemoved: number;
}

interface CommitDialogData {
  repositoryInitialized: boolean;
  repositoryRoot: string | null;
  branchName: string | null;
  allChanges: CommitChangeStats;
  stagedChanges: CommitChangeStats;
  stagedFiles: number;
  unstagedFiles: number;
  untrackedFiles: number;
  hasChanges: boolean;
  hasStagedChanges: boolean;
  push: {
    available: boolean;
    reason: string | null;
    upstreamBranch: string | null;
  };
  createPullRequest: {
    available: boolean;
    reason: string | null;
    repositoryLabel: string | null;
  };
}

interface CommitRecoveryState {
  resolvedMessage: string;
  action: CommitRecoveryAction;
}

interface StableGitMetadataState {
  cwd: string;
  value: unknown;
}

interface GitChangesPanelState {
  cwd: string;
  stagedDiff: string;
  unstagedDiff: string;
  untrackedDiff: string;
  branchDiff: string;
  branchBaseLabel: string | null;
  branchHeadLabel: string | null;
}

function buildEmptyGitChangesPanelState(cwd: string): GitChangesPanelState {
  return {
    cwd,
    stagedDiff: "",
    unstagedDiff: "",
    untrackedDiff: "",
    branchDiff: "",
    branchBaseLabel: null,
    branchHeadLabel: null,
  };
}

function asFiniteNumber(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function asNullableString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function extractCommitChangeStats(value: unknown): CommitChangeStats {
  const record = asRecord(value);
  if (!record) {
    return { filesChanged: 0, linesAdded: 0, linesRemoved: 0 };
  }
  return {
    filesChanged: asFiniteNumber(record.filesChanged),
    linesAdded: asFiniteNumber(record.linesAdded),
    linesRemoved: asFiniteNumber(record.linesRemoved),
  };
}

function parseCommitDialogData(value: unknown): CommitDialogData {
  const record = asRecord(value);
  const pushRecord = asRecord(record?.push);
  const createPullRequestRecord = asRecord(record?.createPullRequest);
  return {
    repositoryInitialized: record?.repositoryInitialized === true,
    repositoryRoot: asNullableString(record?.repositoryRoot),
    branchName: asNullableString(record?.branchName),
    allChanges: extractCommitChangeStats(record?.allChanges),
    stagedChanges: extractCommitChangeStats(record?.stagedChanges),
    stagedFiles: asFiniteNumber(record?.stagedFiles),
    unstagedFiles: asFiniteNumber(record?.unstagedFiles),
    untrackedFiles: asFiniteNumber(record?.untrackedFiles),
    hasChanges: record?.hasChanges === true,
    hasStagedChanges: record?.hasStagedChanges === true,
    push: {
      available: pushRecord?.available === true,
      reason: asNullableString(pushRecord?.reason),
      upstreamBranch: asNullableString(pushRecord?.upstreamBranch),
    },
    createPullRequest: {
      available: createPullRequestRecord?.available === true,
      reason: asNullableString(createPullRequestRecord?.reason),
      repositoryLabel: asNullableString(createPullRequestRecord?.repositoryLabel),
    },
  };
}

function extractIsGitRepository(value: unknown): boolean | null {
  const record = asRecord(value);
  if (typeof record?.isGitRepository !== "boolean") {
    return null;
  }
  return record.isGitRepository;
}

function extractUnifiedDiff(value: unknown, key: string): string {
  const record = asRecord(value);
  const diffRecord = asRecord(record?.[key]);
  return typeof diffRecord?.unifiedDiff === "string" ? diffRecord.unifiedDiff : "";
}

function splitCommitMessageParts(message: string): { subject: string; body: string } {
  const normalized = message.trim();
  const [subject, ...rest] = normalized.split(/\r?\n/);
  return {
    subject: subject?.trim() ?? "",
    body: rest.join("\n").trim(),
  };
}

function workspaceLabelFromCwd(cwd: string | null): string | null {
  if (!cwd) {
    return null;
  }
  const normalized = cwd.replace(/\\/g, "/").replace(/\/+$/, "");
  const segments = normalized.split("/").filter(Boolean);
  return segments.at(-1) ?? cwd;
}

function modeLabel(mode: CollaborationMode | null): string {
  return mode?.mode === "plan" ? "Plan" : "Code";
}

function buildCollaborationMode(
  mode: "default" | "plan",
  model: string,
  effort: ReasoningEffort | null,
): CollaborationMode {
  return {
    mode,
    settings: {
      model,
      reasoning_effort: effort,
      developer_instructions: null,
    },
  };
}

function effortLabel(value: ReasoningEffort | null): string {
  const source = value ?? "medium";
  switch (source) {
    case "xhigh":
      return "Max";
    case "none":
      return "Off";
    default:
      return source.slice(0, 1).toUpperCase() + source.slice(1);
  }
}

function appendPromptToken(prompt: string, token: string): string {
  const trimmedEnd = prompt.replace(/\s+$/, "");
  if (!trimmedEnd) {
    return `${token} `;
  }
  const needsLeadingSpace = !trimmedEnd.endsWith(" ") && !trimmedEnd.endsWith("\n");
  return `${trimmedEnd}${needsLeadingSpace ? " " : ""}${token} `;
}

function isFullAccessDraft(
  approvalPolicy: AskForApproval | null,
  sandboxPolicy: SandboxPolicy | null,
): boolean {
  return approvalPolicy === "never" && sandboxPolicy?.type === "dangerFullAccess";
}

function SessionApp() {
  const { state, dispatch } = useAppStore();
  const ready = state.connection === "ready";
  const controller = useSessionController({ state, dispatch, ready });
  const settingsController = useSettingsController({ state, dispatch, ready });
  const mountedRef = useRef(false);
  const hydratedThreadRef = useRef<string | null>(null);
  const [availableModels, setAvailableModels] = useState<Array<{ model: string; displayName: string }>>([]);
  const [commitDialogOpen, setCommitDialogOpen] = useState(false);
  const [commitDialogData, setCommitDialogData] = useState<CommitDialogData | null>(null);
  const [commitDialogLoading, setCommitDialogLoading] = useState(false);
  const [commitMessage, setCommitMessage] = useState("");
  const [commitIncludeUnstaged, setCommitIncludeUnstaged] = useState(true);
  const [commitNextStep, setCommitNextStep] = useState<CommitNextStep>("commit");
  const [commitRecovery, setCommitRecovery] = useState<CommitRecoveryState | null>(null);
  const [commitError, setCommitError] = useState<string | null>(null);
  const [commitSubmitting, setCommitSubmitting] = useState(false);
  const [stableGitMetadataState, setStableGitMetadataState] = useState<StableGitMetadataState | null>(null);
  const [gitChangesState, setGitChangesState] = useState<GitChangesPanelState | null>(null);
  const [gitChangesLoading, setGitChangesLoading] = useState(false);
  const [gitChangesError, setGitChangesError] = useState<string | null>(null);
  const [gitChangesActionBusy, setGitChangesActionBusy] = useState(false);
  const [gitChangesActionError, setGitChangesActionError] = useState<string | null>(null);
  const [automationDialogOpen, setAutomationDialogOpen] = useState(false);
  const [voiceDialogOpen, setVoiceDialogOpen] = useState(false);
  const [stopDialogOpen, setStopDialogOpen] = useState(false);
  const [systemAppearanceMode, setSystemAppearanceMode] = useState<ResolvedAppearanceMode>(() =>
    getSystemAppearanceMode(typeof window !== "undefined" ? window : null),
  );
  const [browserHostState, setBrowserHostState] = useState<BrowserHostState>({
    visible: false,
    controlMode: "assistant",
    activeTabId: null,
    tabs: [],
  });
  const [windowsSandboxFallbackReason, setWindowsSandboxFallbackReason] = useState<string | null>(null);
  const [composerOverlayHeight, setComposerOverlayHeight] = useState(160);
  const [pinnedThreadIds, setPinnedThreadIds] = useState(() =>
    readPinnedThreadIds(typeof window !== "undefined" ? window.localStorage : null),
  );
  const [sidebarLayout, setSidebarLayout] = useState(() =>
    readSessionSidebarLayout(typeof window !== "undefined" ? window.localStorage : null),
  );
  const [sidebarResizing, setSidebarResizing] = useState(false);
  const [rightPanelWidth, setRightPanelWidth] = useState(() =>
    readSessionRightPanelWidth(typeof window !== "undefined" ? window.localStorage : null),
  );
  const [rightPanelResizing, setRightPanelResizing] = useState(false);
  const composerStackRef = useRef<HTMLDivElement | null>(null);
  const sessionLayoutRef = useRef<HTMLDivElement | null>(null);
  const sessionSurfaceBodyRef = useRef<HTMLDivElement | null>(null);
  const sidebarResizePointerIdRef = useRef<number | null>(null);
  const sidebarLayoutRef = useRef(sidebarLayout);
  const rightPanelResizePointerIdRef = useRef<number | null>(null);
  const rightPanelWidthRef = useRef(rightPanelWidth);
  const selectedThreadId = state.session.selectedThreadId ?? state.session.threadId;
  const sidebarCollapsed = sidebarLayout.collapsed;

  useEffect(() => {
    sidebarLayoutRef.current = sidebarLayout;
  }, [sidebarLayout]);

  useEffect(() => {
    rightPanelWidthRef.current = rightPanelWidth;
  }, [rightPanelWidth]);

  useEffect(() => {
    persistSessionSidebarLayout(sidebarLayout, typeof window !== "undefined" ? window.localStorage : null);
  }, [sidebarLayout]);

  useEffect(() => {
    persistSessionRightPanelWidth(rightPanelWidth, typeof window !== "undefined" ? window.localStorage : null);
  }, [rightPanelWidth]);

  useEffect(() => {
    persistPinnedThreadIds(pinnedThreadIds, typeof window !== "undefined" ? window.localStorage : null);
  }, [pinnedThreadIds]);

  useEffect(() => {
    if (mountedRef.current) {
      return;
    }
    mountedRef.current = true;
    ensureDevCodexStub();
    if (!window.codex?.initialize) {
      dispatch({ type: "init/error", error: "window.codex.initialize is unavailable" });
      return;
    }
    dispatch({ type: "init/start" });

    void (async () => {
      let lastError: unknown = null;
      for (let attempt = 1; attempt <= INIT_MAX_ATTEMPTS; attempt += 1) {
        try {
          await window.codex.initialize(CLIENT_INFO, {
            capabilities: { experimentalApi: true },
          });
          const sandboxBootstrap = await bootstrapWindowsSandbox(window.codex);
          if (sandboxBootstrap.status === "fallback") {
            const reason = sandboxBootstrap.error ?? "Windows sandbox setup failed.";
            setWindowsSandboxFallbackReason(reason);
            dispatch({
              type: "session/startDraft/update",
              patch: {
                approvalPolicy: FULL_ACCESS_APPROVAL_POLICY,
                sandboxPolicy: FULL_ACCESS_SANDBOX_POLICY,
              },
            });
            dispatchSystemLog(
              dispatch,
              "Windows sandbox unavailable",
              `${reason} Falling back to full access so file changes can still run on Windows.`,
              "err",
            );
          }
          dispatch({ type: "init/success" });
          return;
        } catch (error) {
          lastError = error;
          if (attempt < INIT_MAX_ATTEMPTS) {
            await sleep(INIT_RETRY_DELAY_MS * attempt);
          }
        }
      }
      dispatch({
        type: "init/error",
        error: `Initialize failed after ${INIT_MAX_ATTEMPTS} attempts: ${parseErrorMessage(lastError)}`,
      });
    })();
  }, [dispatch]);

  const loadAppearance = settingsController.loadAppearance;
  useEffect(() => {
    if (state.settings.appearance.lastLoadedAt !== null || state.settings.appearance.loading) {
      return;
    }
    void loadAppearance();
  }, [loadAppearance, state.settings.appearance.lastLoadedAt, state.settings.appearance.loading]);

  useEffect(() => {
    return watchSystemAppearance(
      typeof window !== "undefined" ? window : null,
      setSystemAppearanceMode,
    );
  }, []);

  useEffect(() => {
    if (!window.electronBridge?.onBrowserHostStateChange || !window.electronBridge?.invokeBrowserHost) {
      return;
    }
    const unsubscribe = window.electronBridge.onBrowserHostStateChange((nextState) => {
      setBrowserHostState(nextState);
    });
    void window.electronBridge
      .invokeBrowserHost({ type: "getState" })
      .then((nextState) => {
        setBrowserHostState(nextState);
      })
      .catch(() => {
        // Keep the default empty state in browser-only dev mode or if the host is unavailable.
      });
    return unsubscribe;
  }, []);

  const loadWorkspaceProjects = controller.loadWorkspaceProjects;
  const loadThreads = controller.loadThreads;
  const updateTurnStartDraft = controller.updateTurnStartDraft;
  const loadWorkspaceProjectsRef = useRef(loadWorkspaceProjects);
  const loadThreadsRef = useRef(loadThreads);
  loadWorkspaceProjectsRef.current = loadWorkspaceProjects;
  loadThreadsRef.current = loadThreads;
  useEffect(() => {
    if (!ready) {
      return;
    }
    void (async () => {
      await loadWorkspaceProjectsRef.current();
      await loadThreadsRef.current({ includeArchived: state.session.showArchivedThreads });
    })();
  }, [ready, state.session.showArchivedThreads]);

  useEffect(() => {
    if (!ready) {
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        if (typeof window.codex.listModels !== "function") {
          const fallbackModels = [{ model: "anthropic:claude-3.5-sonnet", displayName: "Claude 3.5 Sonnet" }];
          if (!cancelled) {
            setAvailableModels(fallbackModels);
            if (!state.session.startDraft.model) {
              updateTurnStartDraft({ model: fallbackModels[0]?.model ?? null });
            }
          }
          return;
        }
        const response = await window.codex.listModels({ limit: 100, includeHidden: false });
        if (cancelled) {
          return;
        }
        const nextModels = response.data
          .filter((item) => !item.hidden)
          .map((item) => ({ model: item.model, displayName: item.displayName }));
        setAvailableModels(nextModels);
        if (!state.session.startDraft.model) {
          const defaultModel = response.data.find((item) => item.isDefault) ?? response.data[0];
          if (defaultModel) {
            updateTurnStartDraft({ model: defaultModel.model });
          }
        }
      } catch (error) {
        if (!cancelled) {
          dispatch({ type: "session/error", error: parseErrorMessage(error) });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [dispatch, ready, state.session.startDraft.model, updateTurnStartDraft]);

  const hydrateThread = controller.hydrateThread;
  useEffect(() => {
    if (!ready || !selectedThreadId || hydratedThreadRef.current === selectedThreadId) {
      return;
    }
    hydratedThreadRef.current = selectedThreadId;
    void hydrateThread(selectedThreadId);
  }, [hydrateThread, ready, selectedThreadId]);

  const selectedThread = useMemo(() => {
    if (!selectedThreadId) {
      return null;
    }
    return state.session.threads.find((thread) => thread.id === selectedThreadId) ?? null;
  }, [selectedThreadId, state.session.threads]);
  const selectedProject = useMemo(
    () => state.session.projects.find((project) => project.id === state.session.selectedProjectId) ?? null,
    [state.session.projects, state.session.selectedProjectId],
  );
  const currentCwd = selectedThread?.cwd ?? selectedProject?.primaryRoot ?? null;
  const workspaceLabel = selectedProject?.name ?? workspaceLabelFromCwd(currentCwd);

  const readStableMetadata = controller.readStableMetadata;
  useEffect(() => {
    if (!ready) {
      return;
    }
    if (!currentCwd) {
      setStableGitMetadataState(null);
      return;
    }
    let cancelled = false;
    setStableGitMetadataState((previous) =>
      previous && sameWorkspacePath(previous.cwd, currentCwd) ? previous : null,
    );
    void readStableMetadata(currentCwd)
      .then((value) => {
        if (cancelled) {
          return;
        }
        setStableGitMetadataState({ cwd: currentCwd, value });
      })
      .catch((error) => {
        if (cancelled) {
          return;
        }
        const parsed = parseErrorMessage(error);
        dispatch({ type: "session/error", error: parsed });
      });
    return () => {
      cancelled = true;
    };
  }, [currentCwd, dispatch, readStableMetadata, ready]);

  const currentStableGitMetadata =
    currentCwd !== null && stableGitMetadataState && sameWorkspacePath(stableGitMetadataState.cwd, currentCwd)
      ? stableGitMetadataState.value
      : null;
  const gitRepositoryInitialized = extractIsGitRepository(currentStableGitMetadata);
  const currentGitChangesState =
    currentCwd !== null && gitChangesState && sameWorkspacePath(gitChangesState.cwd, currentCwd)
      ? gitChangesState
      : null;

  const refreshSyncedBranchState = controller.refreshSyncedBranchState;
  useEffect(() => {
    if (!ready || !currentCwd || gitRepositoryInitialized !== true) {
      return;
    }
    void refreshSyncedBranchState(currentCwd).catch((error) => {
      dispatch({ type: "session/error", error: parseErrorMessage(error) });
    });
  }, [currentCwd, dispatch, gitRepositoryInitialized, ready, refreshSyncedBranchState]);

  const runGitMethod = controller.runGitMethod;
  const loadGitChanges = useCallback(async (cwd: string) => {
    setGitChangesLoading(true);
    setGitChangesError(null);
    setGitChangesActionError(null);
    try {
      const [trackedChanges, untrackedChanges, branchChanges] = await Promise.all([
        runGitMethod("staged-and-unstaged-changes", { cwd }),
        runGitMethod("untracked-changes", { cwd }),
        runGitMethod("branch-changes", { cwd }),
      ]);
      const branchRecord = asRecord(branchChanges);
      setGitChangesState({
        cwd,
        stagedDiff: extractUnifiedDiff(trackedChanges, "stagedChanges"),
        unstagedDiff: extractUnifiedDiff(trackedChanges, "unstagedChanges"),
        untrackedDiff: extractUnifiedDiff(untrackedChanges, "untrackedChanges"),
        branchDiff: extractUnifiedDiff(branchChanges, "branchChanges"),
        branchBaseLabel: asNullableString(branchRecord?.baseBranch),
        branchHeadLabel: asNullableString(branchRecord?.branch),
      });
    } catch (error) {
      setGitChangesError(parseErrorMessage(error));
    } finally {
      setGitChangesLoading(false);
    }
  }, [runGitMethod]);

  const resetGitChangesPanelState = useCallback((cwd: string) => {
    setGitChangesState(buildEmptyGitChangesPanelState(cwd));
    setGitChangesError(null);
    setGitChangesLoading(false);
  }, []);

  const refreshGitChangesPanel = useCallback(async (cwd: string, metadata?: unknown | null) => {
    let resolvedMetadata = metadata;
    if (!resolvedMetadata) {
      resolvedMetadata = await controller.readStableMetadata(cwd);
      setStableGitMetadataState({ cwd, value: resolvedMetadata });
    }
    if (extractIsGitRepository(resolvedMetadata) !== true) {
      resetGitChangesPanelState(cwd);
      return;
    }
    await Promise.all([
      controller.refreshSyncedBranchState(cwd),
      loadGitChanges(cwd),
    ]);
  }, [controller, loadGitChanges, resetGitChangesPanelState]);

  const refreshGitUi = useCallback(async (cwd: string, metadata?: unknown | null) => {
    if (state.session.gitPanelOpen) {
      await refreshGitChangesPanel(cwd, metadata);
      return;
    }
    await controller.refreshSyncedBranchState(cwd);
  }, [controller, refreshGitChangesPanel, state.session.gitPanelOpen]);

  useEffect(() => {
    if (!currentCwd) {
      setGitChangesState(null);
      setGitChangesError(null);
      setGitChangesLoading(false);
      setGitChangesActionError(null);
      setGitChangesActionBusy(false);
      return;
    }
    setGitChangesState((previous) =>
      previous && sameWorkspacePath(previous.cwd, currentCwd) ? previous : null,
    );
    setGitChangesError(null);
    setGitChangesLoading(false);
    setGitChangesActionError(null);
    setGitChangesActionBusy(false);
  }, [currentCwd]);

  useEffect(() => {
    if (!state.session.gitPanelOpen || !currentCwd) {
      return;
    }
    void refreshGitChangesPanel(currentCwd, currentStableGitMetadata).catch((error) => {
      setGitChangesError(parseErrorMessage(error));
      setGitChangesLoading(false);
    });
  }, [currentCwd, currentStableGitMetadata, refreshGitChangesPanel, state.session.gitPanelOpen]);

  const readCommitDialogState = controller.readCommitDialogState;
  useEffect(() => {
    if (!commitDialogOpen || !currentCwd) {
      return;
    }
    let cancelled = false;
    setCommitDialogLoading(true);
    void readCommitDialogState(currentCwd)
      .then((value) => {
        if (cancelled) {
          return;
        }
        setCommitDialogData(parseCommitDialogData(value));
      })
      .catch((error) => {
        if (cancelled) {
          return;
        }
        const parsed = parseErrorMessage(error);
        setCommitError(parsed);
        dispatch({ type: "session/error", error: parsed });
      })
      .finally(() => {
        if (!cancelled) {
          setCommitDialogLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [commitDialogOpen, currentCwd, dispatch, readCommitDialogState]);

  const currentSyncedBranchState =
    currentCwd !== null && sameWorkspacePath(extractGitStateCwd(state.session.git.lastSyncedBranchState), currentCwd)
      ? state.session.git.lastSyncedBranchState
      : null;
  const diffStats = gitRepositoryInitialized === true ? extractDiffStats(currentSyncedBranchState) : { added: 0, removed: 0 };
  const shouldShowInitRepositoryAction = gitRepositoryInitialized === false;
  const gitStatusBusy =
    Boolean(state.session.git.requestingByMethod["stable-metadata"]) ||
    Boolean(state.session.git.requestingByMethod["synced-branch-state"]);
  const gitPrimaryActionBusy =
    Boolean(state.session.git.requestingByMethod["commit-dialog-state"]) ||
    Boolean(state.session.git.requestingByMethod["git-init-repo"]) ||
    Boolean(state.session.git.requestingByMethod.commit) ||
    Boolean(state.session.git.requestingByMethod.push) ||
    Boolean(state.session.git.requestingByMethod["create-pull-request"]);
  const gitBusy =
    gitStatusBusy ||
    gitPrimaryActionBusy ||
    Boolean(state.session.git.requestingByMethod["create-worktree"]) ||
    Boolean(state.session.git.requestingByMethod["stage-changes"]) ||
    Boolean(state.session.git.requestingByMethod["unstage-changes"]) ||
    Boolean(state.session.git.requestingByMethod["restore-changes"]);
  const gitError =
    state.session.git.errorByMethod["stable-metadata"] ??
    state.session.git.errorByMethod["synced-branch-state"] ??
    state.session.git.errorByMethod["commit-dialog-state"] ??
    state.session.git.errorByMethod["git-init-repo"] ??
    state.session.git.errorByMethod.commit ??
    state.session.git.errorByMethod.push ??
    state.session.git.errorByMethod["create-pull-request"] ??
    state.session.git.errorByMethod["create-worktree"] ??
    state.session.git.errorByMethod["stage-changes"] ??
    state.session.git.errorByMethod["unstage-changes"] ??
    state.session.git.errorByMethod["restore-changes"] ??
    null;
  const commitHasRecovery = commitRecovery !== null;
  const commitSelectedChanges = commitIncludeUnstaged
    ? commitDialogData?.allChanges ?? { filesChanged: 0, linesAdded: 0, linesRemoved: 0 }
    : commitDialogData?.stagedChanges ?? { filesChanged: 0, linesAdded: 0, linesRemoved: 0 };
  const canCommitForScope = commitIncludeUnstaged
    ? commitDialogData?.hasChanges === true
    : commitDialogData?.hasStagedChanges === true;
  const commitNextStepAvailable =
    commitNextStep === "commit"
      ? true
      : commitNextStep === "commitAndPush"
        ? commitDialogData?.push.available === true
        : commitDialogData?.createPullRequest.available === true;
  const commitContinueLabel = commitHasRecovery
    ? commitRecovery.action === "push"
      ? "Retry push"
      : commitRecovery.action === "createPr"
        ? "Retry create PR"
        : "Retry push and create PR"
    : commitSubmitting
      ? "Continuing..."
      : "Continue";
  const commitScopeHint = commitIncludeUnstaged
    ? "All tracked and untracked changes will be included."
    : "Only already staged changes will be committed.";
  const commitScopeDisabledReason = commitIncludeUnstaged
    ? null
    : commitDialogData && !commitDialogData.hasStagedChanges
      ? "No staged changes are available."
      : null;
  const commitBranchLabel = commitDialogData?.branchName ?? "Detached HEAD";
  const commitChangesLabel = commitDialogLoading
    ? "Loading..."
    : commitSelectedChanges.filesChanged > 0
      ? `${commitSelectedChanges.filesChanged} files, +${commitSelectedChanges.linesAdded} -${commitSelectedChanges.linesRemoved}`
      : "Clean";
  const commitContinueDisabled =
    commitSubmitting ||
    commitDialogLoading ||
    !currentCwd ||
    (commitHasRecovery ? false : !canCommitForScope || !commitNextStepAvailable);

  const toolInputApproval = state.session.approvals.find(
    (approval): approval is ToolInputApprovalRequest => approval.kind === "toolInput",
  ) ?? null;
  const hasTurnPlan = state.session.turnPlanSteps.length > 0;
  const hasPendingApprovals = state.session.approvals.length > 0;
  const resolvedModelDraft =
    state.session.startDraft.model ?? availableModels[0]?.model ?? "anthropic:claude-3.5-sonnet";
  const permissionMode = isFullAccessDraft(
    state.session.startDraft.approvalPolicy,
    state.session.startDraft.sandboxPolicy,
  )
    ? "full"
    : "default";

  const onPromptKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      if (state.session.running) {
        void controller.steerTurn();
        return;
      }
      void controller.runTurn();
    }
  };

  const onOpenWorkspace = () => {
    if (!currentCwd) {
      dispatch({ type: "session/error", error: "No cwd available to open" });
      return;
    }
    void window.codex.openPath(currentCwd).catch((error) => {
      dispatch({ type: "session/error", error: parseErrorMessage(error) });
    });
  };

  const closeCommitDialog = () => {
    if (commitSubmitting) {
      return;
    }
    setCommitDialogOpen(false);
    setCommitDialogData(null);
    setCommitDialogLoading(false);
    setCommitMessage("");
    setCommitIncludeUnstaged(true);
    setCommitNextStep("commit");
    setCommitRecovery(null);
    setCommitError(null);
  };

  const onInitializeRepository = useCallback(async () => {
    if (!currentCwd) {
      dispatch({ type: "session/error", error: "No cwd available for repository initialization" });
      return;
    }
    try {
      await controller.initializeRepository(currentCwd);
      const metadata = await controller.readStableMetadata(currentCwd);
      setStableGitMetadataState({ cwd: currentCwd, value: metadata });
      if (extractIsGitRepository(metadata) === true) {
        await refreshGitUi(currentCwd, metadata);
        if (!state.session.gitPanelOpen) {
          resetGitChangesPanelState(currentCwd);
        }
      }
    } catch (error) {
      dispatch({ type: "session/error", error: parseErrorMessage(error) });
    }
  }, [controller, currentCwd, dispatch, refreshGitUi, resetGitChangesPanelState, state.session.gitPanelOpen]);

  const onOpenChangesPanel = () => {
    if (state.session.gitPanelOpen) {
      controller.setGitPanelOpen(false);
      return;
    }
    controller.setGitPanelOpen(true);
    if (!currentCwd) {
      setGitChangesState(null);
      setGitChangesError(null);
      setGitChangesLoading(false);
    } else if (gitRepositoryInitialized === false) {
      resetGitChangesPanelState(currentCwd);
    } else {
      setGitChangesLoading(true);
      setGitChangesError(null);
    }
  };

  const runGitChangesMutation = useCallback(async (method: string, paths: string[]) => {
    if (!currentCwd || gitRepositoryInitialized !== true) {
      return;
    }
    setGitChangesActionBusy(true);
    setGitChangesActionError(null);
    try {
      await runGitMethod(method, { cwd: currentCwd, paths });
      await refreshGitChangesPanel(currentCwd, currentStableGitMetadata);
    } catch (error) {
      const parsed = parseErrorMessage(error);
      setGitChangesActionError(parsed);
      dispatch({ type: "session/error", error: parsed });
    } finally {
      setGitChangesActionBusy(false);
    }
  }, [currentCwd, currentStableGitMetadata, dispatch, gitRepositoryInitialized, refreshGitChangesPanel, runGitMethod]);

  const onCommit = async () => {
    if (!currentCwd) {
      dispatch({ type: "session/error", error: "No cwd available for commit" });
      return;
    }
    let repositoryInitialized = gitRepositoryInitialized;
    if (repositoryInitialized === null) {
      try {
        const metadata = await controller.readStableMetadata(currentCwd);
        setStableGitMetadataState({ cwd: currentCwd, value: metadata });
        repositoryInitialized = extractIsGitRepository(metadata);
      } catch (error) {
        dispatch({ type: "session/error", error: parseErrorMessage(error) });
        return;
      }
    }
    if (repositoryInitialized === null) {
      dispatch({ type: "session/error", error: "Unable to determine whether the current directory is a Git repository" });
      return;
    }
    if (repositoryInitialized === false) {
      await onInitializeRepository();
      return;
    }
    setCommitDialogData(null);
    setCommitDialogLoading(true);
    setCommitMessage("");
    setCommitIncludeUnstaged(true);
    setCommitNextStep("commit");
    setCommitRecovery(null);
    setCommitError(null);
    setCommitDialogOpen(true);
  };

  const runCommitPostAction = async (cwd: string, resolvedMessage: string, action: CommitRecoveryAction) => {
    const { subject, body } = splitCommitMessageParts(resolvedMessage);
    if (action === "push") {
      await controller.pushChanges({ cwd });
      return;
    }
    if (action === "createPr") {
      const result = await controller.createPullRequest({
        cwd,
        title: subject || resolvedMessage,
        body,
      });
      const resultRecord = asRecord(result);
      const createdUrl = asNullableString(resultRecord?.message);
      if (createdUrl?.startsWith("http")) {
        await window.codex.openExternal(createdUrl);
      }
      return;
    }
    await controller.pushChanges({ cwd });
    try {
      const result = await controller.createPullRequest({
        cwd,
        title: subject || resolvedMessage,
        body,
      });
      const resultRecord = asRecord(result);
      const createdUrl = asNullableString(resultRecord?.message);
      if (createdUrl?.startsWith("http")) {
        await window.codex.openExternal(createdUrl);
      }
    } catch (error) {
      throw new Error(`create-pr:${parseErrorMessage(error)}`);
    }
  };

  const submitCommit = async () => {
    if (!currentCwd) {
      setCommitError("No cwd available for commit.");
      return;
    }
    setCommitSubmitting(true);
    setCommitError(null);
    try {
      if (commitRecovery) {
        try {
          await runCommitPostAction(currentCwd, commitRecovery.resolvedMessage, commitRecovery.action);
          await controller.refreshSyncedBranchState(currentCwd);
          closeCommitDialog();
        } catch (error) {
          const parsed = parseErrorMessage(error);
          const failedAfterPush = parsed.startsWith("create-pr:");
          const cleanMessage = failedAfterPush ? parsed.slice("create-pr:".length).trim() : parsed;
          setCommitRecovery({
            resolvedMessage: commitRecovery.resolvedMessage,
            action: failedAfterPush ? "createPr" : commitRecovery.action,
          });
          setCommitError(cleanMessage);
        }
        return;
      }

      if (!canCommitForScope) {
        setCommitError(commitScopeDisabledReason ?? "No changes are available for the selected commit scope.");
        return;
      }
      if (!commitNextStepAvailable) {
        setCommitError(
          commitNextStep === "commitAndPush"
            ? commitDialogData?.push.reason ?? "Push is unavailable."
            : commitDialogData?.createPullRequest.reason ?? "Pull request creation is unavailable.",
        );
        return;
      }

      const submittedMessage = commitMessage.trim();
      const commitResult = asRecord(
        await controller.commitChanges({
          cwd: currentCwd,
          message: submittedMessage,
          includeUnstaged: commitIncludeUnstaged,
        }),
      );
      const commitResultMessage = asNullableString(commitResult?.message);
      const resolvedMessage =
        submittedMessage ||
        (commitResultMessage ? commitResultMessage.replace(/^[0-9a-f]{7,}\s+/, "") : "") ||
        "chore: update workspace changes";

      if (commitNextStep === "commit") {
        await refreshGitUi(currentCwd, currentStableGitMetadata);
        closeCommitDialog();
        return;
      }

      const recoveryAction: CommitRecoveryAction =
        commitNextStep === "commitAndPush" ? "push" : "pushAndCreatePr";
      try {
        await runCommitPostAction(currentCwd, resolvedMessage, recoveryAction);
        await refreshGitUi(currentCwd, currentStableGitMetadata);
        closeCommitDialog();
      } catch (error) {
        await refreshGitUi(currentCwd, currentStableGitMetadata);
        const parsed = parseErrorMessage(error);
        const failedAfterPush = parsed.startsWith("create-pr:");
        const cleanMessage = failedAfterPush ? parsed.slice("create-pr:".length).trim() : parsed;
        setCommitRecovery({
          resolvedMessage,
          action: failedAfterPush ? "createPr" : recoveryAction,
        });
        setCommitError(`Commit created, but the next step failed. ${cleanMessage}`);
        dispatch({ type: "session/error", error: `Commit created, but the next step failed. ${cleanMessage}` });
      }
    } catch (error) {
      const parsed = parseErrorMessage(error);
      setCommitError(parsed);
      dispatch({ type: "session/error", error: parsed });
    } finally {
      setCommitSubmitting(false);
    }
  };

  const onCreateWorktree = () => {
    if (!currentCwd) {
      dispatch({ type: "session/error", error: "No cwd available for worktree create" });
      return;
    }
    void onCreateWorktreeForThread(currentCwd);
  };

  const onCreateWorktreeForThread = async (cwd: string) => {
    try {
      await controller.createWorktree({ cwd });
      await controller.refreshSyncedBranchState(cwd);
    } catch (error) {
      dispatch({ type: "session/error", error: parseErrorMessage(error) });
    }
  };

  const onArchiveThread = async (threadId: string) => {
    try {
      await window.codex.archiveThread({ threadId });
      dispatch({
        type: "session/thread/archiveState",
        threadId,
        archived: true,
      });
    } catch (error) {
      dispatch({
        type: "session/error",
        threadId,
        error: parseErrorMessage(error),
      });
    }
  };

  const onUnarchiveThread = async (threadId: string) => {
    try {
      await window.codex.unarchiveThread({ threadId });
      dispatch({
        type: "session/thread/archiveState",
        threadId,
        archived: false,
      });
    } catch (error) {
      dispatch({
        type: "session/error",
        threadId,
        error: parseErrorMessage(error),
      });
    }
  };

  const onToggleArchiveThread = (threadId: string) => {
    const thread = state.session.threads.find((entry) => entry.id === threadId) ?? null;
    if (!thread) {
      return;
    }
    if (thread.archived) {
      void onUnarchiveThread(threadId);
      return;
    }
    void onArchiveThread(threadId);
  };

  const onAddDirectory = () => {
    void window.codex.pickDirectory()
      .then((pickedPath) => {
        if (!pickedPath) {
          return;
        }
        return controller.createWorkspaceProjectFromDirectory(pickedPath);
      })
      .catch((error) => {
        dispatch({ type: "session/error", error: parseErrorMessage(error) });
      });
  };

  const onToggleArchiveSelected = () => {
    if (!selectedThreadId) {
      return;
    }
    onToggleArchiveThread(selectedThreadId);
  };

  const onTogglePinnedThread = (threadId: string) => {
    setPinnedThreadIds((current) => {
      if (current[threadId]) {
        const next = { ...current };
        delete next[threadId];
        return next;
      }
      return {
        ...current,
        [threadId]: true,
      };
    });
  };

  const requestStopTurn = () => {
    if (!state.session.threadId || !state.session.activeTurnId) {
      return;
    }
    setStopDialogOpen(true);
  };

  const onSelectMode = (mode: "default" | "plan") => {
    controller.updateTurnStartDraft({
      collaborationMode: buildCollaborationMode(mode, resolvedModelDraft, state.session.startDraft.effort),
    });
  };

  const onSelectEffort = (effort: ReasoningEffort) => {
    controller.updateTurnStartDraft({
      effort,
      collaborationMode: state.session.startDraft.collaborationMode
        ? {
            ...state.session.startDraft.collaborationMode,
            settings: {
              ...state.session.startDraft.collaborationMode.settings,
              model: resolvedModelDraft,
              reasoning_effort: effort,
            },
          }
        : null,
    });
  };

  const onPermissionChange = (mode: "default" | "full") => {
    if (mode === "default" && windowsSandboxFallbackReason) {
      dispatchSystemLog(
        dispatch,
        "Default permissions unavailable",
        `${windowsSandboxFallbackReason} Keep this session on full access to avoid Windows file-change failures.`,
        "err",
      );
      dispatch({
        type: "session/startDraft/update",
        patch: {
          approvalPolicy: FULL_ACCESS_APPROVAL_POLICY,
          sandboxPolicy: FULL_ACCESS_SANDBOX_POLICY,
        },
      });
      return;
    }
    controller.updateTurnStartDraft({
      approvalPolicy: mode === "full" ? FULL_ACCESS_APPROVAL_POLICY : null,
      sandboxPolicy: mode === "full" ? FULL_ACCESS_SANDBOX_POLICY : null,
    });
  };

  const openAutomationChat = async () => {
    dispatch({ type: "session/mainView/set", mainView: "chat" });
    if (state.session.threadId || state.session.transcript.length > 0) {
      await controller.startNewThreadNow();
    }
    dispatch({ type: "session/prompt", prompt: AUTOMATION_CHAT_PROMPT });
    setAutomationDialogOpen(false);
  };

  const onInsertPromptToken = (token: string) => {
    const currentPrompt = state.session.running ? state.session.steerDraft : state.session.promptDraft;
    const nextPrompt = appendPromptToken(currentPrompt, token);
    dispatch(
      state.session.running
        ? { type: "session/steer/draft", value: nextPrompt }
        : { type: "session/prompt", prompt: nextPrompt },
    );
  };

  const onUsePromptSuggestion = (prompt: string) => {
    dispatch({ type: "session/mainView/set", mainView: "chat" });
    dispatch({ type: "session/prompt", prompt });
  };

  const onApprovePlanExecution = () => {
    const executionMode = buildCollaborationMode(
      "default",
      resolvedModelDraft,
      state.session.startDraft.effort,
    );
    controller.updateTurnStartDraft({ collaborationMode: executionMode });
    dispatch({ type: "session/mainView/set", mainView: "chat" });
    void controller.runTurnWithOverrides({
      prompt: APPROVE_AND_EXECUTE_PLAN_PROMPT,
      startDraftPatch: {
        collaborationMode: executionMode,
      },
    });
  };

  const onSubmitApproval = (approvalId: string, decision: ApprovalDecisionInput) => {
    void controller.submitApproval(approvalId, decision);
  };

  const onDismissRuntimeActivity = (activityId: string) => {
    dispatch({ type: "session/activity/dismiss", activityId });
  };

  const onDismissModelReroute = (threadId: string, turnId: string) => {
    dispatch({ type: "session/model/rerouted/dismiss", threadId, turnId });
  };

  const onRequestModelChange = (model: string) => {
    const nextModel = model.trim();
    if (!nextModel) {
      controller.updateTurnStartDraft({ model: null });
      return;
    }
    if (nextModel === resolvedModelDraft) {
      return;
    }
    controller.updateTurnStartDraft({ model: nextModel });
  };

  const mainView = state.session.mainView;
  const showChat = mainView === "chat";
  const showNewThread = mainView === "newThread";
  const showComposerView = mainView === "chat" || mainView === "newThread";
  const sidePanelOpen = showChat && (state.session.panelOpen || state.session.gitPanelOpen);

  useLayoutEffect(() => {
    if (typeof document === "undefined") {
      return;
    }
    applyAppearanceToRoot(
      document.documentElement,
      state.settings.appearance.data,
      systemAppearanceMode,
    );
  }, [state.settings.appearance.data, systemAppearanceMode]);

  useLayoutEffect(() => {
    if (!showComposerView) {
      setComposerOverlayHeight(0);
      return;
    }

    const node = composerStackRef.current;
    if (!node) {
      return;
    }

    const updateHeight = () => {
      const nextHeight = Math.ceil(node.getBoundingClientRect().height);
      if (nextHeight > 0) {
        setComposerOverlayHeight(nextHeight);
      }
    };

    updateHeight();

    if (typeof ResizeObserver === "undefined") {
      return;
    }

    const observer = new ResizeObserver(() => {
      updateHeight();
    });
    observer.observe(node);

    return () => observer.disconnect();
  }, [hasTurnPlan, showComposerView, toolInputApproval, state.session.running]);

  useLayoutEffect(() => {
    if (sidebarCollapsed) {
      return;
    }

    const node = sessionLayoutRef.current;
    if (!node) {
      return;
    }

    const clampToLayout = () => {
      const layoutWidth = node.getBoundingClientRect().width;
      const nextWidth = clampSessionSidebarWidth(sidebarLayoutRef.current.width, layoutWidth);
      if (nextWidth !== sidebarLayoutRef.current.width) {
        setSidebarLayout((current) => (current.collapsed ? current : { ...current, width: nextWidth }));
      }
    };

    clampToLayout();

    if (typeof ResizeObserver === "undefined") {
      return;
    }

    const observer = new ResizeObserver(() => {
      clampToLayout();
    });
    observer.observe(node);

    return () => observer.disconnect();
  }, [sidebarCollapsed]);

  useLayoutEffect(() => {
    if (!sidePanelOpen) {
      return;
    }

    const node = sessionSurfaceBodyRef.current;
    if (!node) {
      return;
    }

    const clampToLayout = () => {
      const layoutWidth = node.getBoundingClientRect().width;
      const nextWidth = clampSessionRightPanelWidth(rightPanelWidthRef.current, layoutWidth);
      if (nextWidth !== rightPanelWidthRef.current) {
        setRightPanelWidth(nextWidth);
      }
    };

    clampToLayout();

    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", clampToLayout);
      return () => window.removeEventListener("resize", clampToLayout);
    }

    const observer = new ResizeObserver(() => {
      clampToLayout();
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [sidePanelOpen]);

  useEffect(() => {
    if (!sidebarResizing) {
      return;
    }

    const finishResize = () => {
      sidebarResizePointerIdRef.current = null;
      setSidebarResizing(false);
    };

    const onPointerMove = (event: PointerEvent) => {
      if (sidebarResizePointerIdRef.current !== event.pointerId) {
        return;
      }

      const layoutNode = sessionLayoutRef.current;
      if (!layoutNode) {
        return;
      }

      const layoutRect = layoutNode.getBoundingClientRect();
      const rawWidth = event.clientX - layoutRect.left;

      if (sidebarLayoutRef.current.collapsed) {
        if (rawWidth < SESSION_SIDEBAR_EXPAND_THRESHOLD) {
          return;
        }

        const nextWidth = clampSessionSidebarWidth(rawWidth, layoutRect.width);
        setSidebarLayout({ collapsed: false, width: nextWidth });
        return;
      }

      const nextWidth = clampSessionSidebarWidth(rawWidth, layoutRect.width);
      if (nextWidth !== sidebarLayoutRef.current.width) {
        setSidebarLayout((current) => ({ ...current, width: nextWidth }));
      }
    };

    const onPointerUp = (event: PointerEvent) => {
      if (sidebarResizePointerIdRef.current !== event.pointerId) {
        return;
      }
      finishResize();
    };

    const onPointerCancel = (event: PointerEvent) => {
      if (sidebarResizePointerIdRef.current !== event.pointerId) {
        return;
      }
      finishResize();
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerCancel);

    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerCancel);
    };
  }, [sidebarResizing]);

  useEffect(() => {
    if (!rightPanelResizing) {
      return;
    }

    const finishResize = () => {
      rightPanelResizePointerIdRef.current = null;
      setRightPanelResizing(false);
    };

    const onPointerMove = (event: PointerEvent) => {
      if (rightPanelResizePointerIdRef.current !== event.pointerId) {
        return;
      }

      const layoutNode = sessionSurfaceBodyRef.current;
      if (!layoutNode) {
        return;
      }

      const layoutRect = layoutNode.getBoundingClientRect();
      const rawWidth = layoutRect.right - event.clientX;
      const nextWidth = clampSessionRightPanelWidth(rawWidth, layoutRect.width);
      if (nextWidth !== rightPanelWidthRef.current) {
        setRightPanelWidth(nextWidth);
      }
    };

    const onPointerUp = (event: PointerEvent) => {
      if (rightPanelResizePointerIdRef.current !== event.pointerId) {
        return;
      }
      finishResize();
    };

    const onPointerCancel = (event: PointerEvent) => {
      if (rightPanelResizePointerIdRef.current !== event.pointerId) {
        return;
      }
      finishResize();
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerCancel);

    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerCancel);
    };
  }, [rightPanelResizing]);

  const onToggleSidebarCollapsed = () => {
    setSidebarLayout((current) => ({
      ...current,
      collapsed: !current.collapsed,
      width: current.width || SESSION_SIDEBAR_DEFAULT_WIDTH,
    }));
  };

  const onSidebarResizerPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) {
      return;
    }

    const layoutNode = sessionLayoutRef.current;
    if (!layoutNode) {
      return;
    }

    event.preventDefault();
    sidebarResizePointerIdRef.current = event.pointerId;
    setSidebarResizing(true);
  };

  const onSidebarResizerKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const layoutNode = sessionLayoutRef.current;
    const layoutWidth = layoutNode?.getBoundingClientRect().width ?? Number.POSITIVE_INFINITY;

    switch (event.key) {
      case "ArrowLeft":
        event.preventDefault();
        if (sidebarCollapsed) {
          return;
        }
        setSidebarLayout((current) => ({
          ...current,
          width: clampSessionSidebarWidth(current.width - 16, layoutWidth),
        }));
        break;
      case "ArrowRight":
        event.preventDefault();
        setSidebarLayout((current) => ({
          collapsed: false,
          width: clampSessionSidebarWidth(
            (current.collapsed ? SESSION_SIDEBAR_DEFAULT_WIDTH : current.width) + 16,
            layoutWidth,
          ),
        }));
        break;
      case "Home":
        event.preventDefault();
        setSidebarLayout((current) => ({
          ...current,
          collapsed: false,
          width: clampSessionSidebarWidth(0, layoutWidth),
        }));
        break;
      case "End":
        event.preventDefault();
        setSidebarLayout((current) => ({
          ...current,
          collapsed: false,
          width: clampSessionSidebarWidth(Number.POSITIVE_INFINITY, layoutWidth),
        }));
        break;
      case "Enter":
      case " ":
        event.preventDefault();
        onToggleSidebarCollapsed();
        break;
      default:
        break;
    }
  };

  const onRightPanelResizerPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !sidePanelOpen) {
      return;
    }

    if (!sessionSurfaceBodyRef.current) {
      return;
    }

    event.preventDefault();
    rightPanelResizePointerIdRef.current = event.pointerId;
    setRightPanelResizing(true);
  };

  const onRightPanelResizerKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!sidePanelOpen) {
      return;
    }

    const layoutNode = sessionSurfaceBodyRef.current;
    const layoutWidth = layoutNode?.getBoundingClientRect().width ?? Number.POSITIVE_INFINITY;

    switch (event.key) {
      case "ArrowLeft":
        event.preventDefault();
        setRightPanelWidth((current) => clampSessionRightPanelWidth(current + 16, layoutWidth));
        break;
      case "ArrowRight":
        event.preventDefault();
        setRightPanelWidth((current) => clampSessionRightPanelWidth(current - 16, layoutWidth));
        break;
      case "Home":
        event.preventDefault();
        setRightPanelWidth(clampSessionRightPanelWidth(SESSION_RIGHT_PANEL_MIN_WIDTH, layoutWidth));
        break;
      case "End":
        event.preventDefault();
        setRightPanelWidth(clampSessionRightPanelWidth(SESSION_RIGHT_PANEL_MAX_WIDTH, layoutWidth));
        break;
      case "Enter":
      case " ":
        event.preventDefault();
        setRightPanelWidth((current) =>
          clampSessionRightPanelWidth(
            current === SESSION_RIGHT_PANEL_DEFAULT_WIDTH ? SESSION_RIGHT_PANEL_MIN_WIDTH : SESSION_RIGHT_PANEL_DEFAULT_WIDTH,
            layoutWidth,
          ),
        );
        break;
      default:
        break;
    }
  };

  const sessionMainStyle = {
    "--session-main-bottom-inset": `${showComposerView ? composerOverlayHeight : 0}px`,
  } as CSSProperties;
  const sessionShellStyle = {
    "--session-current-sidebar-width": sidebarCollapsed
      ? `${SESSION_SIDEBAR_COLLAPSED_WIDTH}px`
      : `${sidebarLayout.width}px`,
    "--session-current-right-panel-width": `${rightPanelWidth}px`,
  } as CSSProperties;

  const invokeBrowserHost = useCallback(async (command: BrowserHostCommand) => {
    if (!window.electronBridge?.invokeBrowserHost) {
      return;
    }
    try {
      const nextState = await window.electronBridge.invokeBrowserHost(command);
      setBrowserHostState(nextState);
    } catch (error) {
      dispatch({ type: "session/error", error: parseErrorMessage(error) });
    }
  }, [dispatch]);

  if (state.page === "settings") {
    return (
      <div className="window-shell window-shell--settings">
        <WindowChrome variant="settings" />
        <div className="window-shell__body">
          <SettingsScreen
            ready={ready}
            settingsDomain={state.settingsDomain}
            settings={state.settings}
            controller={settingsController}
            onDomainChange={(domain) => dispatch({ type: "ui/page", page: "settings", settingsDomain: domain })}
            onBackToSession={() => dispatch({ type: "ui/page", page: "session" })}
            onDeveloperInstructionsChange={(value) => dispatch({ type: "settings/draft", value })}
            onStartMcpChat={() => {
              dispatch({ type: "session/mainView/set", mainView: "chat" });
              dispatch({ type: "session/prompt", prompt: MCP_BUILD_VIA_CHAT_PROMPT });
              dispatch({ type: "ui/page", page: "session" });
            }}
          />
        </div>
      </div>
    );
  }

  return (
    <div
      className={`window-shell window-shell--session${sidebarCollapsed ? " is-sidebar-collapsed" : ""}${sidebarResizing ? " is-sidebar-resizing" : ""}${rightPanelResizing ? " is-right-panel-resizing" : ""}`}
      style={sessionShellStyle}
    >
      <WindowChrome variant="session" hasRightPanel={sidePanelOpen} />
      <div className="window-shell__body">
        <div ref={sessionLayoutRef} className="session-layout">
          <SessionSidebar
            collapsed={sidebarCollapsed}
            onToggleCollapsed={onToggleSidebarCollapsed}
            projects={state.session.projects}
            selectedProjectId={state.session.selectedProjectId}
            threadProjectIdsByThreadId={state.session.threadProjectIdsByThreadId}
            pinnedThreadIdsByThreadId={pinnedThreadIds}
            threads={state.session.threads}
            selectedThreadId={selectedThreadId}
            loading={state.session.threadsLoading}
            error={state.session.threadsError}
            projectsLoading={state.session.projectsLoading}
            projectsError={state.session.projectsError}
            selectedRowStyle={state.session.running ? "outlined" : "filled"}
            selectedRowActions={state.session.running ? "running" : "archive"}
            rollbackDraft={state.session.rollbackDraft}
            onRollbackDraftChange={(value) => dispatch({ type: "session/rollback/draft", value })}
            onStartNewThread={() => {
              dispatch({ type: "session/prompt", prompt: "" });
              dispatch({ type: "session/newThread/reset", threadId: null });
              dispatch({ type: "session/mainView/set", mainView: "newThread" });
            }}
            onRefreshThreads={() => void controller.loadThreads({ includeArchived: state.session.showArchivedThreads })}
            onOpenAutomations={() => setAutomationDialogOpen(true)}
            showArchivedThreads={state.session.showArchivedThreads}
            onToggleShowArchived={() =>
              dispatch({
                type: "session/threads/showArchived",
                value: !state.session.showArchivedThreads,
              })
            }
            onSelectProject={(projectId) => void controller.selectWorkspaceProject(projectId)}
            onOpenProjectRoot={(rootPath) => {
              void window.codex.openPath(rootPath).catch((error) => {
                dispatch({ type: "session/error", error: parseErrorMessage(error) });
              });
            }}
            onRemoveWorkspaceProjectRoot={(projectId, rootPath) =>
              void controller.removeWorkspaceProjectRoot(projectId, rootPath)
            }
            onRenameProject={(projectId, name) => void controller.renameWorkspaceProject(projectId, name)}
            onSelectThread={(threadId) => {
              const thread = state.session.threads.find((entry) => entry.id === threadId) ?? null;
              const projectId = thread
                ? resolveThreadProjectId(
                    thread,
                    state.session.projects,
                    state.session.threadProjectIdsByThreadId,
                  )
                : null;
              if (projectId !== null) {
                void controller.selectWorkspaceProject(projectId);
              } else {
                void controller.selectWorkspaceProject(null);
              }
              dispatch({ type: "session/thread/select", threadId });
            }}
            onRenameSelectedThread={(name) => void controller.renameSelectedThread(name)}
            onResumeSelectedThread={() => void controller.resumeSelectedThread()}
            onForkSelectedThread={() => void controller.forkSelectedThread()}
            onCompactSelectedThread={() => void controller.compactSelectedThread()}
            onRollbackSelectedThread={() => void controller.rollbackSelectedThread()}
            onToggleArchiveSelected={onToggleArchiveSelected}
            onToggleArchiveThread={onToggleArchiveThread}
            onTogglePinnedThread={onTogglePinnedThread}
            onCreateSelectedWorktree={onCreateWorktree}
            onCreateWorktreeForThread={onCreateWorktreeForThread}
            onAddDirectory={onAddDirectory}
            skillsActive={mainView === "skills"}
            onToggleSkills={() =>
              dispatch({
                type: "session/mainView/set",
                mainView: mainView === "skills" ? "chat" : "skills",
              })
            }
            settingsActive={false}
            onOpenSettings={() => dispatch({ type: "ui/page", page: "settings", settingsDomain: "general" })}
          />
          <div
            className={`session-layout__sidebar-resizer${sidebarResizing ? " is-active" : ""}`}
            role="separator"
            aria-label="Resize sidebar"
            aria-orientation="vertical"
            aria-valuemin={SESSION_SIDEBAR_COLLAPSED_WIDTH}
            aria-valuemax={520}
            aria-valuenow={sidebarCollapsed ? SESSION_SIDEBAR_COLLAPSED_WIDTH : sidebarLayout.width}
            tabIndex={0}
            onPointerDown={onSidebarResizerPointerDown}
            onKeyDown={onSidebarResizerKeyDown}
          />

          <section
            className={`session-surface${sidePanelOpen ? " has-right-panel" : ""}${!showChat ? " session-surface--body-only" : ""}`}
          >
            {showChat ? (
              <SessionToolbar
                title={selectedThread?.name ?? "New thread"}
                gitBusy={gitBusy}
                gitPrimaryActionBusy={gitPrimaryActionBusy}
                gitPrimaryActionLabel={shouldShowInitRepositoryAction ? "Init repo" : "Commit"}
                gitPrimaryActionIcon={shouldShowInitRepositoryAction ? "git-branch-plus" : "git-commit"}
                diffAdded={diffStats.added}
                diffRemoved={diffStats.removed}
                showWorktree={gitRepositoryInitialized === true && state.session.transcript.length === 0 && !state.session.running && !hasPendingApprovals}
                onOpenWorkspace={onOpenWorkspace}
                onGitPrimaryAction={onCommit}
                onOpenChangesPanel={onOpenChangesPanel}
                onCreateWorktree={onCreateWorktree}
                onOpenToolPanel={() => {
                  if (state.session.panelOpen && state.session.panelTab === "toolEvents") {
                    controller.setPanelOpen(false);
                    return;
                  }
                  controller.setPanelOpen(true);
                  controller.selectPanelTab("toolEvents");
                }}
                onToggleRightPanel={() => controller.setPanelOpen(!state.session.panelOpen)}
              />
            ) : null}

            <div
              ref={sessionSurfaceBodyRef}
              className={`session-surface__body${sidePanelOpen ? " has-right-panel" : ""}`}
            >
              <main className="session-main" style={sessionMainStyle}>
                {showChat ? (
                  <>
                    <SessionTranscript
                      transcript={state.session.transcript}
                      liveAssistantMarkdown={state.session.liveAssistantMarkdown}
                      error={state.session.error}
                      gitError={gitError}
                      activeTurnId={state.session.activeTurnId}
                      running={state.session.running}
                      toolEvents={state.session.toolEvents}
                      toolItems={state.session.toolItems}
                      agentsRegistry={state.session.agentsRegistry}
                      suppressEmptyState={hasPendingApprovals}
                      onUsePromptSuggestion={onUsePromptSuggestion}
                      workspaceLabel={workspaceLabel}
                      workspacePath={currentCwd}
                      turnPlanExplanation={state.session.turnPlanExplanation}
                      turnPlanDelta={state.session.turnPlanDelta}
                      planProposalsByTurnId={state.session.planProposalsByTurnId}
                      onApprovePlanExecution={!state.session.running ? onApprovePlanExecution : undefined}
                    >
                      <SessionRuntimeCards
                        currentThreadId={state.session.threadId}
                        currentTurnId={state.session.activeTurnId}
                        modelReroutes={state.session.modelReroutes}
                        activityCards={state.session.activityCards}
                        onDismissActivity={onDismissRuntimeActivity}
                        onDismissModelReroute={onDismissModelReroute}
                        onStopTurn={state.session.running ? requestStopTurn : undefined}
                      />
                      <SessionApprovals
                        approvals={state.session.approvals}
                        allowWritesUnder={state.session.allowWritesUnder}
                        onSubmitDecision={onSubmitApproval}
                      />
                    </SessionTranscript>
                    <div
                      ref={composerStackRef}
                      className={`session-main__composer-stack${hasTurnPlan ? " session-main__composer-stack--with-plan" : ""}`}
                    >
                      <SessionComposer
                        ready={ready}
                        running={state.session.running}
                        variant={toolInputApproval ? "pending" : state.session.running ? "running" : "default"}
                        promptDraft={state.session.running ? state.session.steerDraft : state.session.promptDraft}
                        modelDraft={resolvedModelDraft}
                        modelOptions={availableModels}
                        effortValue={state.session.startDraft.effort}
                        effortLabel={effortLabel(state.session.startDraft.effort)}
                        modeLabel={modeLabel(state.session.startDraft.collaborationMode)}
                        cwdLabel={currentCwd ?? "workspace"}
                        permissionMode={permissionMode}
                        pendingContent={
                          toolInputApproval ? (
                            <SessionToolInputWizard approval={toolInputApproval} onSubmitDecision={onSubmitApproval} />
                          ) : undefined
                        }
                        onPromptChange={(prompt) =>
                          dispatch(
                            state.session.running
                              ? { type: "session/steer/draft", value: prompt }
                              : { type: "session/prompt", prompt },
                          )
                        }
                        onPromptKeyDown={onPromptKeyDown}
                        onInsertPromptToken={onInsertPromptToken}
                        onSend={() => void (state.session.running ? controller.steerTurn() : controller.runTurn())}
                        onStop={requestStopTurn}
                        onSelectMode={onSelectMode}
                        onModelInput={onRequestModelChange}
                        onSelectEffort={onSelectEffort}
                        onPermissionChange={onPermissionChange}
                        onOpenVoiceInputHelp={() => setVoiceDialogOpen(true)}
                      />
                      <SessionExecutionPlan steps={state.session.turnPlanSteps} />
                    </div>
                  </>
                ) : showNewThread ? (
                  <>
                    <SessionNewThreadView
                      projects={state.session.projects}
                      selectedProjectId={state.session.selectedProjectId}
                      onSelectProject={(projectId) => {
                        void controller.selectWorkspaceProject(projectId);
                      }}
                      onAddProject={onAddDirectory}
                      onUsePromptSuggestion={(prompt) => dispatch({ type: "session/prompt", prompt })}
                    />
                    <div ref={composerStackRef} className="session-main__composer-stack">
                      <SessionComposer
                        ready={ready}
                        running={false}
                        variant="default"
                        promptDraft={state.session.promptDraft}
                        modelDraft={resolvedModelDraft}
                        modelOptions={availableModels}
                        effortValue={state.session.startDraft.effort}
                        effortLabel={effortLabel(state.session.startDraft.effort)}
                        modeLabel={modeLabel(state.session.startDraft.collaborationMode)}
                        cwdLabel={currentCwd ?? "workspace"}
                        permissionMode={permissionMode}
                        onPromptChange={(prompt) => dispatch({ type: "session/prompt", prompt })}
                        onPromptKeyDown={onPromptKeyDown}
                        onInsertPromptToken={onInsertPromptToken}
                        onSend={() => void controller.runTurn()}
                        onStop={requestStopTurn}
                        onSelectMode={onSelectMode}
                        onModelInput={onRequestModelChange}
                        onSelectEffort={onSelectEffort}
                        onPermissionChange={onPermissionChange}
                        onOpenVoiceInputHelp={() => setVoiceDialogOpen(true)}
                      />
                    </div>
                  </>
                ) : (
                  <SessionSkillsView
                    ready={ready}
                    settings={state.settings}
                    controller={settingsController}
                    currentCwd={currentCwd}
                    extraRoots={[]}
                  />
                )}
              </main>

              {showChat && sidePanelOpen ? (
                <div
                  className={`session-surface__right-panel-resizer${rightPanelResizing ? " is-active" : ""}`}
                  role="separator"
                  aria-label="Resize right panel"
                  aria-orientation="vertical"
                  aria-valuemin={SESSION_RIGHT_PANEL_MIN_WIDTH}
                  aria-valuemax={SESSION_RIGHT_PANEL_MAX_WIDTH}
                  aria-valuenow={rightPanelWidth}
                  tabIndex={0}
                  onPointerDown={onRightPanelResizerPointerDown}
                  onKeyDown={onRightPanelResizerKeyDown}
                />
              ) : null}

              {showChat && !state.session.gitPanelOpen ? (
                <SessionRightPanel
                  open={state.session.panelOpen}
                  browserState={browserHostState}
                  planSteps={state.session.turnPlanSteps}
                  onCreateTab={(url) => void invokeBrowserHost({ type: "createTab", url, activate: true })}
                  onActivateTab={(tabId) => void invokeBrowserHost({ type: "activateTab", tabId })}
                  onCloseTab={(tabId) => void invokeBrowserHost({ type: "closeTab", tabId })}
                  onNavigate={(url) => void invokeBrowserHost({ type: "navigate", url })}
                  onGoBack={() => void invokeBrowserHost({ type: "goBack" })}
                  onGoForward={() => void invokeBrowserHost({ type: "goForward" })}
                  onReload={() => void invokeBrowserHost({ type: "reload" })}
                  onOpenExternal={() => void invokeBrowserHost({ type: "openExternal" })}
                  onSetControlMode={(mode) => void invokeBrowserHost({ type: "setControlMode", mode })}
                />
              ) : null}
              {showChat ? (
      <SessionGitPanel
        open={state.session.gitPanelOpen}
        turnDiff={state.session.turnDiff}
                  changesPanel={{
                    cwd: currentCwd,
                    repositoryInitialized: gitRepositoryInitialized,
                    loading: gitChangesLoading,
                    error: gitChangesError,
                    actionBusy: gitChangesActionBusy,
                    actionError: gitChangesActionError,
                    stagedDiff: currentGitChangesState?.stagedDiff ?? "",
                    unstagedDiff: currentGitChangesState?.unstagedDiff ?? "",
                    untrackedDiff: currentGitChangesState?.untrackedDiff ?? "",
                    branchDiff: currentGitChangesState?.branchDiff ?? "",
                    branchBaseLabel: currentGitChangesState?.branchBaseLabel ?? null,
                    branchHeadLabel: currentGitChangesState?.branchHeadLabel ?? null,
        }}
        onRefreshChanges={() => {
          if (currentCwd) {
            void refreshGitChangesPanel(currentCwd, currentStableGitMetadata);
          }
        }}
                  onStageChanges={(paths) => {
                    void runGitChangesMutation("stage-changes", paths);
                  }}
                  onUnstageChanges={(paths) => {
                    void runGitChangesMutation("unstage-changes", paths);
                  }}
                  onRestoreChanges={(paths) => {
                    void runGitChangesMutation("restore-changes", paths);
                  }}
                />
              ) : null}
            </div>
          </section>
        </div>

        <ModalDialog
          open={stopDialogOpen}
          title="Stop running turn"
          description={
            state.session.threadId && state.session.activeTurnId
              ? `Thread ${state.session.threadId} | Turn ${state.session.activeTurnId}`
              : "Stop the currently running turn?"
          }
          onClose={() => setStopDialogOpen(false)}
        >
          <ConfirmStopTurnCard
            threadId={state.session.threadId ?? "--"}
            turnId={state.session.activeTurnId ?? "--"}
            onKeepRunning={() => setStopDialogOpen(false)}
            onStop={() => {
              setStopDialogOpen(false);
              void controller.interruptTurn();
            }}
          />
        </ModalDialog>

        <ModalDialog
          open={commitDialogOpen}
          title="Commit changes"
          description={commitDialogData?.repositoryRoot ?? (currentCwd ? `Repository: ${currentCwd}` : "No repository selected.")}
          onClose={closeCommitDialog}
          width={620}
        >
          <form
            className="modal-form commit-dialog"
            onSubmit={(event) => {
              event.preventDefault();
              void submitCommit();
            }}
          >
            <div className="commit-dialog__meta-grid">
              <div className="commit-dialog__meta-label">Branch</div>
              <div className="commit-dialog__meta-value commit-dialog__meta-value--with-icon">
                <SessionIcon name="git-branch" size={14} />
                <span>{commitBranchLabel}</span>
              </div>
              <div className="commit-dialog__meta-label">Changes</div>
              <div className="commit-dialog__meta-value commit-dialog__meta-value--changes">
                <span>{commitChangesLabel}</span>
              </div>
            </div>

            <label className="commit-dialog__toggle-row">
              <span className="commit-dialog__toggle">
                <input
                  type="checkbox"
                  checked={commitIncludeUnstaged}
                  disabled={commitHasRecovery}
                  onChange={(event) => setCommitIncludeUnstaged(event.target.checked)}
                />
                <span className="commit-dialog__toggle-track">
                  <span className="commit-dialog__toggle-thumb" />
                </span>
              </span>
              <span className="commit-dialog__toggle-copy">
                <span className="commit-dialog__toggle-title">Include unstaged changes</span>
                <span className="commit-dialog__toggle-hint">
                  {commitHasRecovery
                    ? "A commit has already been created. Only the remaining post-commit step can be retried now."
                    : commitScopeHint}
                </span>
                {commitScopeDisabledReason && !commitHasRecovery ? (
                  <span className="commit-dialog__toggle-hint commit-dialog__toggle-hint--error">{commitScopeDisabledReason}</span>
                ) : null}
              </span>
            </label>

            <label className="modal-field">
              <span className="modal-field__label">Commit message</span>
              <textarea
                className="modal-input commit-dialog__message-input"
                value={commitMessage}
                onChange={(event) => setCommitMessage(event.target.value)}
                placeholder="Leave blank to auto-generate a commit message."
                autoFocus
                rows={3}
                disabled={commitHasRecovery}
              />
            </label>

            <div className="commit-dialog__steps">
              <div className="modal-field__label">Next step</div>
              <label className={`commit-dialog__step${commitNextStep === "commit" ? " is-selected" : ""}${commitHasRecovery ? " is-disabled" : ""}`}>
                <input
                  type="radio"
                  name="commit-next-step"
                  value="commit"
                  checked={commitNextStep === "commit"}
                  disabled={commitHasRecovery}
                  onChange={() => setCommitNextStep("commit")}
                />
                <span className="commit-dialog__step-icon">
                  <SessionIcon name="git-commit" size={16} />
                </span>
                <span className="commit-dialog__step-copy">
                  <span className="commit-dialog__step-title">Commit</span>
                </span>
                <span className="commit-dialog__step-check">
                  {commitNextStep === "commit" ? <SessionIcon name="check" size={16} /> : null}
                </span>
              </label>

              <label className={`commit-dialog__step${commitNextStep === "commitAndPush" ? " is-selected" : ""}${!commitDialogData?.push.available || commitHasRecovery ? " is-disabled" : ""}`}>
                <input
                  type="radio"
                  name="commit-next-step"
                  value="commitAndPush"
                  checked={commitNextStep === "commitAndPush"}
                  disabled={!commitDialogData?.push.available || commitHasRecovery}
                  onChange={() => setCommitNextStep("commitAndPush")}
                />
                <span className="commit-dialog__step-icon">
                  <SessionIcon name="arrow-up" size={16} />
                </span>
                <span className="commit-dialog__step-copy">
                  <span className="commit-dialog__step-title">Commit and push</span>
                  {commitDialogData?.push.reason && !commitDialogData.push.available ? (
                    <span className="commit-dialog__step-hint">{commitDialogData.push.reason}</span>
                  ) : null}
                </span>
                <span className="commit-dialog__step-check">
                  {commitNextStep === "commitAndPush" ? <SessionIcon name="check" size={16} /> : null}
                </span>
              </label>

              <label className={`commit-dialog__step${commitNextStep === "commitAndCreatePr" ? " is-selected" : ""}${!commitDialogData?.createPullRequest.available || commitHasRecovery ? " is-disabled" : ""}`}>
                <input
                  type="radio"
                  name="commit-next-step"
                  value="commitAndCreatePr"
                  checked={commitNextStep === "commitAndCreatePr"}
                  disabled={!commitDialogData?.createPullRequest.available || commitHasRecovery}
                  onChange={() => setCommitNextStep("commitAndCreatePr")}
                />
                <span className="commit-dialog__step-icon">
                  <SessionIcon name="github" size={16} />
                </span>
                <span className="commit-dialog__step-copy">
                  <span className="commit-dialog__step-title">Commit and create PR</span>
                  {commitDialogData?.createPullRequest.available ? (
                    <span className="commit-dialog__step-hint">
                      {commitDialogData.createPullRequest.repositoryLabel
                        ? `Using ${commitDialogData.createPullRequest.repositoryLabel}`
                        : "Create a pull request with GitHub CLI."}
                    </span>
                  ) : (
                    <span className="commit-dialog__step-hint">
                      {commitDialogData?.createPullRequest.reason ?? "Requires GitHub CLI."}
                    </span>
                  )}
                </span>
                <span className="commit-dialog__step-check">
                  {commitNextStep === "commitAndCreatePr" ? <SessionIcon name="check" size={16} /> : null}
                </span>
              </label>
            </div>

            {commitRecovery ? (
              <p className="commit-dialog__recovery-note">
                A commit was already created. Continue will retry only the remaining post-commit step.
              </p>
            ) : null}
            {commitError ? <p className="error">{commitError}</p> : null}
            <div className="modal-actions">
              <button
                type="button"
                className="secondary-btn"
                disabled={commitSubmitting}
                onClick={closeCommitDialog}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="secondary-btn secondary-btn--primary"
                disabled={commitContinueDisabled}
              >
                {commitContinueLabel}
              </button>
            </div>
          </form>
        </ModalDialog>

        <ModalDialog
          open={automationDialogOpen}
          title="Automations"
          description="This build does not expose a dedicated automation manager. You can still create an automation through Codex chat."
          onClose={() => setAutomationDialogOpen(false)}
        >
          <div className="modal-copy">
            <p className="modal-copy__body">
              The chat handoff will open a fresh thread when you already have an active conversation, then prefill an automation setup prompt.
            </p>
            <div className="modal-actions">
              <button type="button" className="secondary-btn" onClick={() => setAutomationDialogOpen(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="secondary-btn secondary-btn--primary"
                onClick={() => void openAutomationChat()}
              >
                Open in chat
              </button>
            </div>
          </div>
        </ModalDialog>

        <ModalDialog
          open={voiceDialogOpen}
          title="Voice input unavailable"
          description="Realtime voice ingress exists, but this desktop build does not expose a microphone capture or realtime control path yet."
          onClose={() => setVoiceDialogOpen(false)}
        >
          <div className="modal-copy">
            <p className="modal-copy__body">
              Keep using text input for now. When realtime start/send/stop APIs land in the desktop bridge, this button can become a real recorder entrypoint.
            </p>
            <div className="modal-actions">
              <button type="button" className="secondary-btn secondary-btn--primary" onClick={() => setVoiceDialogOpen(false)}>
                Close
              </button>
            </div>
          </div>
        </ModalDialog>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <AppStoreProvider>
      <SessionApp />
    </AppStoreProvider>
  );
}
