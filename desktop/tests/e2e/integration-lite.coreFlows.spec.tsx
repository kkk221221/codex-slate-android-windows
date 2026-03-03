import { describe, expect, it } from "vitest";
import { appReducer, createInitialState } from "../../src/renderer/src/state/appReducer";
import {
  sessionRuntimeReducer,
} from "../../src/renderer/src/state/runtime/sessionRuntimeReducer";
import {
  createInitialSessionRuntimeState,
} from "../../src/renderer/src/state/runtime/sessionRuntimeTypes";

describe("integration-lite core flows", () => {
  it("covers initialization -> open session -> approval enqueue -> turn complete", () => {
    let state = createInitialState();
    state = appReducer(state, { type: "init/start" });
    state = appReducer(state, { type: "init/success" });
    expect(state.connection).toBe("ready");

    state = appReducer(state, { type: "session/thread", threadId: "thread-1" });
    state = appReducer(state, {
      type: "session/turn/start",
      threadId: "thread-1",
      turnId: "turn-1",
      prompt: "explain this codebase",
    });
    expect(state.session.threadId).toBe("thread-1");
    expect(state.session.activeTurnId).toBe("turn-1");
    expect(state.session.running).toBe(true);

    state = appReducer(state, {
      type: "session/approval/enqueue",
      approval: {
        id: "approval-1",
        kind: "command",
        createdAt: 101,
        requestId: "request-1",
        threadId: "thread-1",
        turnId: "turn-1",
        itemId: "item-1",
        submitting: false,
        submitted: false,
        error: null,
        selectedDecision: null,
        params: {
          threadId: "thread-1",
          turnId: "turn-1",
          itemId: "item-1",
          command: "git status",
          cwd: "D:/github/codex",
          reason: "need approval",
        },
      },
    });
    expect(state.session.approvals).toHaveLength(1);

    state = appReducer(state, {
      type: "session/turn/status",
      threadId: "thread-1",
      turnId: "turn-1",
      status: "completed",
    });
    expect(state.session.running).toBe(false);
    expect(state.session.activeTurnId).toBeNull();
    expect(state.session.turnStatus).toBe("completed");

    let runtime = createInitialSessionRuntimeState();

    runtime = sessionRuntimeReducer(runtime, {
      type: "runtime/resume/required",
      reason: "connection-ready",
    });
    runtime = sessionRuntimeReducer(runtime, { type: "runtime/resume/start" });
    runtime = sessionRuntimeReducer(runtime, {
      type: "runtime/resume/success",
      threadId: "thread-1",
    });
    runtime = sessionRuntimeReducer(runtime, {
      type: "runtime/turn/start",
      threadId: "thread-1",
      turnId: "turn-1",
    });

    expect(runtime.phase).toBe("running");
    expect(runtime.activeTurnId).toBe("turn-1");

    runtime = sessionRuntimeReducer(runtime, { type: "runtime/turn/complete" });
    expect(runtime.phase).toBe("resumed");
    expect(runtime.activeTurnId).toBeNull();
  });

  it("covers approval submit and settings save lifecycle", () => {
    let state = createInitialState();
    state = appReducer(state, {
      type: "session/approval/enqueue",
      approval: {
        id: "approval-1",
        kind: "command",
        createdAt: 101,
        requestId: "request-1",
        threadId: "thread-1",
        turnId: "turn-1",
        itemId: "item-1",
        submitting: false,
        submitted: false,
        error: null,
        selectedDecision: null,
        params: {
          threadId: "thread-1",
          turnId: "turn-1",
          itemId: "item-1",
          command: "git status",
          cwd: "D:/github/codex",
          reason: "need approval",
        },
      },
    });

    state = appReducer(state, {
      type: "session/approval/submitting",
      approvalId: "approval-1",
      decision: "accept",
    });
    expect(state.session.approvals[0]?.submitting).toBe(true);
    expect(state.session.approvals[0]?.selectedDecision).toBe("accept");

    state = appReducer(state, {
      type: "session/approval/submitted",
      approvalId: "approval-1",
    });
    expect(state.session.approvals[0]?.submitted).toBe(true);

    state = appReducer(state, {
      type: "settings/load/success",
      config: {
        model: "gpt-5",
        approval_policy: "never",
        sandbox_mode: "workspace-write",
        profile: null,
        model_reasoning_effort: null,
        model_verbosity: null,
        notify: null,
        hide_agent_reasoning: null,
        show_raw_agent_reasoning: null,
        disable_response_storage: null,
        cleanup_period_days: null,
        include_plan_tool: null,
        preferred_auth_method: null,
        shell_environment_policy: null,
        disable_project_doc_fallback: null,
        projects: null,
        history: null,
        mcp_servers: null,
        model_providers: null,
        experimental_resume: null,
        file_opener: null,
        editor_integration: null,
        model_context_window: null,
        model_max_output_tokens: null,
        instructions: null,
        tool_timeout_ms: null,
        prompt_prefix: null,
        prompt_suffix: null,
        approval_presets: null,
        track_file_moves: null,
        web_search: null,
        responses_originator_header: null,
        use_experimental_streamable_shell_tool: null,
        disable_openai_responses_streaming: null,
        disabled_tools: null,
        tools_web_search_request: null,
        tools: null,
        default_profile: null,
        profiles: null,
        user_instructions: null,
        developer_instructions: "old",
      } as any,
      requirements: null,
      configVersionHint: "test",
      originHint: "test",
    });
    state = appReducer(state, { type: "settings/save/start" });
    expect(state.settings.saving).toBe(true);
    state = appReducer(state, {
      type: "settings/save/success",
      note: "saved",
      savedValue: "model = \"gpt-5\"",
    });
    expect(state.settings.saving).toBe(false);
    expect(state.settings.saveNote).toBe("saved");
    expect(state.settings.config?.developer_instructions).toBe("model = \"gpt-5\"");
  });
});
