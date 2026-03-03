import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { INITIAL_APP_STATE } from "../state/appTypes";
import type { SessionState, SettingsState } from "../state/appTypes";
import { SessionWorkspace } from "../ui/components/SessionWorkspace";
import { SettingsLayout } from "../ui/settings/SettingsLayout";

function createCodexMock() {
  return {
    readConfig: vi.fn().mockResolvedValue({ config: {} }),
    readConfigRequirements: vi.fn().mockResolvedValue({}),
    writeConfigEdits: vi.fn().mockResolvedValue({ filePath: "C:/tmp/config.toml" }),
    listModels: vi.fn().mockResolvedValue({}),
    listMcpServerStatus: vi.fn().mockResolvedValue({ data: [], nextCursor: null }),
    loginMcpServerOauth: vi.fn().mockResolvedValue({ authorizationUrl: "https://example.test/oauth" }),
    reloadMcpServerConfig: vi.fn().mockResolvedValue({}),
    readAccount: vi.fn().mockResolvedValue({ account: null }),
    readAccountRateLimits: vi.fn().mockResolvedValue({ rateLimits: null, rateLimitsByLimitId: {} }),
    listApps: vi.fn().mockResolvedValue({ data: [], nextCursor: null }),
    execCommand: vi.fn().mockResolvedValue({ exitCode: 0, stdout: "", stderr: "" }),
    listThreads: vi.fn().mockResolvedValue({ data: [], nextCursor: null }),
    unarchiveThread: vi.fn().mockResolvedValue({}),
    listSkills: vi.fn().mockResolvedValue({ data: [] }),
    writeSkillsConfig: vi.fn().mockResolvedValue({ effectiveEnabled: true }),
    readAgentsMd: vi.fn().mockResolvedValue(""),
    writeAgentsMd: vi.fn().mockResolvedValue(undefined),
    readRemoteSshConfig: vi.fn().mockResolvedValue(""),
    writeRemoteSshConfig: vi.fn().mockResolvedValue(undefined),
    listLocalEnvironments: vi.fn().mockResolvedValue([]),
    readLocalEnvironment: vi.fn().mockResolvedValue(""),
    writeLocalEnvironment: vi.fn().mockResolvedValue(undefined),
    readWorktreeKeepCount: vi.fn().mockResolvedValue(2),
    writeWorktreeKeepCount: vi.fn().mockResolvedValue(2),
    readWorkspacePaths: vi.fn().mockResolvedValue({
      cwd: "D:/github/codex",
      codexHome: "C:/Users/test/.codex",
    }),
    openExternal: vi.fn().mockResolvedValue(undefined),
    request: vi.fn(),
    initialize: vi.fn(),
    onNotification: vi.fn().mockImplementation(() => () => {}),
  };
}

describe("keyboard a11y flow", () => {
  it("navigates cmdk items with keyboard and selects command without mouse", async () => {
    const user = userEvent.setup();
    const onRunTurn = vi.fn();
    const onLoadThreads = vi.fn();
    const session: SessionState = {
      ...INITIAL_APP_STATE.session,
      promptDraft: "keyboard command",
      running: false,
      activeTurnId: null,
      interrupting: false,
    };

    render(
      <SessionWorkspace
        session={session}
        ready
        onPromptChange={() => {}}
        onSteerDraftChange={() => {}}
        onRollbackDraftChange={() => {}}
        onRunTurn={onRunTurn}
        onLoadThreads={onLoadThreads}
        onSelectThread={() => {}}
        onToggleShowArchived={() => {}}
        onHydrateThread={() => {}}
        onResumeThread={() => {}}
        onForkThread={() => {}}
        onArchiveThread={() => {}}
        onUnarchiveThread={() => {}}
        onRollbackThread={() => {}}
        onInterruptTurn={() => {}}
        onSteerTurn={() => {}}
        onSubmitApproval={() => {}}
      />,
    );

    const input = screen.getByRole("combobox", { name: "Session Command Palette" });
    input.focus();
    expect(input).toHaveFocus();

    await user.keyboard("{ArrowDown}");
    const refreshOption = screen.getByRole("option", { name: /Refresh Threads/i });
    expect(refreshOption).toHaveAttribute("data-selected", "true");

    await user.keyboard("{Enter}");
    expect(onLoadThreads).toHaveBeenCalledTimes(1);
    expect(onRunTurn).not.toHaveBeenCalled();
  });

  it("completes settings keyboard save and escape-back guard flow", async () => {
    const codex = createCodexMock();
    window.codex = codex as unknown as typeof window.codex;
    const settings: SettingsState = {
      ...INITIAL_APP_STATE.settings,
      config: {} as SettingsState["config"],
    };

    render(
      <SettingsLayout
        initialDomain="usage"
        settings={settings}
        onReload={() => {}}
        onSave={() => {}}
        onDraftChange={() => {}}
      />,
    );

    expect(await screen.findByRole("button", { name: "Save Usage" }, { timeout: 5000 })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "s", ctrlKey: true });
    await waitFor(() => {
      expect(codex.writeConfigEdits).toHaveBeenCalled();
    });

    fireEvent.keyDown(window, { key: "Escape" });
    expect(await screen.findByRole("button", { name: "Save General" }, { timeout: 5000 })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Usage" }));
    expect(await screen.findByRole("button", { name: "Save Usage" }, { timeout: 5000 })).toBeInTheDocument();
    const thresholdInput = screen.getByRole("textbox", { name: /^threshold/i });
    thresholdInput.focus();
    fireEvent.keyDown(thresholdInput, { key: "Escape", bubbles: true });

    expect(screen.getByRole("button", { name: "Save Usage" })).toBeInTheDocument();
  });

  it("supports session critical submit via Ctrl/Cmd+Enter without mouse", async () => {
    const user = userEvent.setup();
    const onRunTurn = vi.fn();
    const session: SessionState = {
      ...INITIAL_APP_STATE.session,
      promptDraft: "run with keyboard",
      running: false,
      activeTurnId: null,
      interrupting: false,
    };

    render(
      <SessionWorkspace
        session={session}
        ready
        onPromptChange={() => {}}
        onSteerDraftChange={() => {}}
        onRollbackDraftChange={() => {}}
        onRunTurn={onRunTurn}
        onLoadThreads={() => {}}
        onSelectThread={() => {}}
        onToggleShowArchived={() => {}}
        onHydrateThread={() => {}}
        onResumeThread={() => {}}
        onForkThread={() => {}}
        onArchiveThread={() => {}}
        onUnarchiveThread={() => {}}
        onRollbackThread={() => {}}
        onInterruptTurn={() => {}}
        onSteerTurn={() => {}}
        onSubmitApproval={() => {}}
      />,
    );

    const promptInput = screen.getByRole("textbox", { name: "Prompt" });
    promptInput.focus();
    await user.keyboard("{Enter}");
    expect(onRunTurn).not.toHaveBeenCalled();

    await user.keyboard("{Control>}{Enter}{/Control}");
    expect(onRunTurn).toHaveBeenCalledTimes(1);

    await user.keyboard("{Meta>}{Enter}{/Meta}");
    await user.keyboard("{Enter}");
    expect(onRunTurn).toHaveBeenCalledTimes(2);
  });
});
