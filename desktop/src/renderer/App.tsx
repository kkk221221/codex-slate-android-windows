import {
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
  ConfirmStopTurnCard,
  ConfirmThreadArchiveCard,
} from "./components/session/SystemCards";
import { ModalDialog } from "./components/shared/ModalDialog";
import { WindowChrome } from "./components/shared/WindowChrome";
import { SettingsScreen } from "./components/settings/SettingsScreen";
import { ensureDevCodexStub } from "./devCodexStub";
import { bootstrapWindowsSandbox } from "./windowsSandboxBootstrap";
import { resolveThreadProjectId } from "../logic/state/session/workspaceProjects";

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
  const [commitMessage, setCommitMessage] = useState("chore: update");
  const [commitError, setCommitError] = useState<string | null>(null);
  const [commitSubmitting, setCommitSubmitting] = useState(false);
  const [automationDialogOpen, setAutomationDialogOpen] = useState(false);
  const [voiceDialogOpen, setVoiceDialogOpen] = useState(false);
  const [archiveDialogOpen, setArchiveDialogOpen] = useState(false);
  const [stopDialogOpen, setStopDialogOpen] = useState(false);
  const [windowsSandboxFallbackReason, setWindowsSandboxFallbackReason] = useState<string | null>(null);
  const [composerOverlayHeight, setComposerOverlayHeight] = useState(160);
  const [sidebarLayout, setSidebarLayout] = useState(() =>
    readSessionSidebarLayout(typeof window !== "undefined" ? window.localStorage : null),
  );
  const [sidebarResizing, setSidebarResizing] = useState(false);
  const composerStackRef = useRef<HTMLDivElement | null>(null);
  const sessionLayoutRef = useRef<HTMLDivElement | null>(null);
  const sidebarResizePointerIdRef = useRef<number | null>(null);
  const sidebarLayoutRef = useRef(sidebarLayout);
  const selectedThreadId = state.session.selectedThreadId ?? state.session.threadId;
  const sidebarCollapsed = sidebarLayout.collapsed;

  useEffect(() => {
    sidebarLayoutRef.current = sidebarLayout;
  }, [sidebarLayout]);

  useEffect(() => {
    persistSessionSidebarLayout(sidebarLayout, typeof window !== "undefined" ? window.localStorage : null);
  }, [sidebarLayout]);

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

  const refreshSyncedBranchState = controller.refreshSyncedBranchState;
  useEffect(() => {
    if (!ready || !currentCwd) {
      return;
    }
    void refreshSyncedBranchState(currentCwd).catch((error) => {
      dispatch({ type: "session/error", error: parseErrorMessage(error) });
    });
  }, [currentCwd, dispatch, ready, refreshSyncedBranchState, selectedThreadId]);

  const diffStats = extractDiffStats(state.session.git.lastSyncedBranchState);
  const gitBusy =
    Boolean(state.session.git.requestingByMethod["synced-branch-state"]) ||
    Boolean(state.session.git.requestingByMethod.commit) ||
    Boolean(state.session.git.requestingByMethod["create-worktree"]);
  const gitError =
    state.session.git.errorByMethod["synced-branch-state"] ??
    state.session.git.errorByMethod.commit ??
    state.session.git.errorByMethod["create-worktree"] ??
    null;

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

  const onCommit = () => {
    if (!currentCwd) {
      dispatch({ type: "session/error", error: "No cwd available for commit" });
      return;
    }
    setCommitMessage("chore: update");
    setCommitError(null);
    setCommitDialogOpen(true);
  };

  const submitCommit = async () => {
    if (!currentCwd) {
      setCommitError("No cwd available for commit.");
      return;
    }
    const message = commitMessage.trim();
    if (!message) {
      setCommitError("Commit message is required.");
      return;
    }
    setCommitSubmitting(true);
    setCommitError(null);
    try {
      await controller.commitChanges({
        cwd: currentCwd,
        message,
        includeUnstaged: true,
      });
      await controller.refreshSyncedBranchState(currentCwd);
      setCommitDialogOpen(false);
      setCommitMessage("chore: update");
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
    void controller
      .createWorktree({ cwd: currentCwd })
      .then(() => controller.refreshSyncedBranchState(currentCwd))
      .catch((error) => {
        dispatch({ type: "session/error", error: parseErrorMessage(error) });
      });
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
    if (selectedThread?.archived) {
      void controller.unarchiveSelectedThread();
      return;
    }
    setArchiveDialogOpen(true);
  };

  const requestStopTurn = () => {
    if (!state.session.threadId || !state.session.activeTurnId) {
      return;
    }
    setStopDialogOpen(true);
  };

  const onSelectMode = (mode: "default" | "plan") => {
    const model = resolvedModelDraft;
    controller.updateTurnStartDraft({
      collaborationMode: {
        mode,
        settings: {
          model,
          reasoning_effort: state.session.startDraft.effort,
          developer_instructions: null,
        },
      },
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

  const mainView = state.session.mainView;
  const showChat = mainView === "chat";
  const showNewThread = mainView === "newThread";
  const showComposerView = mainView === "chat" || mainView === "newThread";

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

  const sessionMainStyle = {
    "--session-main-bottom-inset": `${showComposerView ? composerOverlayHeight : 0}px`,
  } as CSSProperties;
  const sessionShellStyle = {
    "--session-current-sidebar-width": sidebarCollapsed
      ? `${SESSION_SIDEBAR_COLLAPSED_WIDTH}px`
      : `${sidebarLayout.width}px`,
  } as CSSProperties;

  return (
    <div
      className={`window-shell window-shell--session${sidebarCollapsed ? " is-sidebar-collapsed" : ""}${sidebarResizing ? " is-sidebar-resizing" : ""}`}
      style={sessionShellStyle}
    >
      <WindowChrome variant="session" hasRightPanel={showChat && state.session.panelOpen} />
      <div className="window-shell__body">
        <div ref={sessionLayoutRef} className="session-layout">
          <SessionSidebar
            collapsed={sidebarCollapsed}
            onToggleCollapsed={onToggleSidebarCollapsed}
            projects={state.session.projects}
            selectedProjectId={state.session.selectedProjectId}
            threadProjectIdsByThreadId={state.session.threadProjectIdsByThreadId}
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
              dispatch({ type: "session/thread", threadId });
            }}
            onRenameSelectedThread={(name) => void controller.renameSelectedThread(name)}
            onResumeSelectedThread={() => void controller.resumeSelectedThread()}
            onForkSelectedThread={() => void controller.forkSelectedThread()}
            onCompactSelectedThread={() => void controller.compactSelectedThread()}
            onRollbackSelectedThread={() => void controller.rollbackSelectedThread()}
            onToggleArchiveSelected={onToggleArchiveSelected}
            onCreateSelectedWorktree={onCreateWorktree}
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
            className={`session-surface${showChat && state.session.panelOpen ? " has-right-panel" : ""}${!showChat ? " session-surface--body-only" : ""}`}
          >
            {showChat ? (
              <SessionToolbar
                title={selectedThread?.name ?? "New thread"}
                gitBusy={gitBusy}
                diffAdded={diffStats.added}
                diffRemoved={diffStats.removed}
                showWorktree={state.session.transcript.length === 0 && !state.session.running && !hasPendingApprovals}
                onOpenWorkspace={onOpenWorkspace}
                onCommit={onCommit}
                onCreateWorktree={onCreateWorktree}
                onOpenToolPanel={() => {
                  controller.setPanelOpen(true);
                  controller.selectPanelTab("toolEvents");
                }}
                onToggleRightPanel={() => controller.setPanelOpen(!state.session.panelOpen)}
              />
            ) : null}

            <div className={`session-surface__body${showChat && state.session.panelOpen ? " has-right-panel" : ""}`}>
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

              {showChat ? (
                <SessionRightPanel
                  open={state.session.panelOpen}
                  tab={state.session.panelTab}
                  toolEvents={state.session.toolEvents}
                  planSteps={state.session.turnPlanSteps}
                  turnDiff={state.session.turnDiff}
                  onSelectTab={(tab) => controller.selectPanelTab(tab)}
                />
              ) : null}
            </div>
          </section>
        </div>

        <ModalDialog
          open={archiveDialogOpen}
          title="Archive thread"
          description={selectedThread?.name ?? selectedThread?.preview ?? "Archive the selected thread?"}
          onClose={() => setArchiveDialogOpen(false)}
        >
          <ConfirmThreadArchiveCard
            onCancel={() => setArchiveDialogOpen(false)}
            onConfirm={() => {
              setArchiveDialogOpen(false);
              void controller.archiveSelectedThread();
            }}
          />
        </ModalDialog>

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
          description={currentCwd ? `Repository: ${currentCwd}` : "No repository selected."}
          onClose={() => {
            if (!commitSubmitting) {
              setCommitDialogOpen(false);
              setCommitError(null);
            }
          }}
        >
          <form
            className="modal-form"
            onSubmit={(event) => {
              event.preventDefault();
              void submitCommit();
            }}
          >
            <label className="modal-field">
              <span className="modal-field__label">Commit message</span>
              <input
                className="modal-input"
                value={commitMessage}
                onChange={(event) => setCommitMessage(event.target.value)}
                placeholder="chore: update"
                autoFocus
              />
            </label>
            <div className="modal-field__hint">All unstaged changes will be included in this commit.</div>
            {commitError ? <p className="error">{commitError}</p> : null}
            <div className="modal-actions">
              <button
                type="button"
                className="secondary-btn"
                disabled={commitSubmitting}
                onClick={() => {
                  setCommitDialogOpen(false);
                  setCommitError(null);
                }}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="secondary-btn secondary-btn--primary"
                disabled={commitSubmitting || !currentCwd}
              >
                {commitSubmitting ? "Committing..." : "Commit"}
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
