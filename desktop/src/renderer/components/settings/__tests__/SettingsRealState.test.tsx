import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { INITIAL_APP_STATE, type AppState, type SettingsControllerApi } from "../../../../logic";
import { SettingsScreen } from "../SettingsScreen";

function buildController(): SettingsControllerApi {
  return {
    loadSettingsConfig: vi.fn(async () => undefined),
    saveDeveloperInstructions: vi.fn(async () => undefined),
    loadAppearance: vi.fn(async () => undefined),
    updateAppearance: vi.fn(),
    saveAppearance: vi.fn(async () => undefined),
    loadMcpServers: vi.fn(async () => undefined),
    reloadMcpServers: vi.fn(async () => undefined),
    setEmbeddedBrowserToolEnabled: vi.fn(async () => undefined),
    setMcpServerEnabled: vi.fn(async () => undefined),
    loginMcpServerOauth: vi.fn(async () => undefined),
    addMcpLocalExecutableServer: vi.fn(async () => undefined),
    setSkillsScanTargets: vi.fn(),
    loadSkills: vi.fn(async () => undefined),
    setSkillEnabled: vi.fn(async () => undefined),
    loadAccount: vi.fn(async () => undefined),
    startAccountBrowserLogin: vi.fn(async () => undefined),
    logoutAccount: vi.fn(async () => undefined),
    loadAccountRateLimits: vi.fn(async () => undefined),
    loadModelsByok: vi.fn(async () => undefined),
    selectModelsByokFile: vi.fn(async () => undefined),
    setModelsByokDraft: vi.fn(),
    saveModelsByok: vi.fn(async () => undefined),
    applyModelsByokActiveFile: vi.fn(async () => undefined),
    verifyModelsByokProvider: vi.fn(async () => undefined),
    dismissConfigWarning: vi.fn(),
    dismissDeprecationNotice: vi.fn(),
    dismissMcpOauth: vi.fn(),
  };
}

function buildSettingsState(mutator?: (state: AppState["settings"]) => void): AppState["settings"] {
  const state = structuredClone(INITIAL_APP_STATE.settings) as AppState["settings"];
  mutator?.(state);
  return state;
}

describe("settings real-state rendering", () => {
  it("renders the refined general settings hero and editor state", () => {
    const settings = buildSettingsState((state) => {
      state.originHint = "workspace";
      state.configVersionHint = "v2";
      state.developerInstructionsDraft = "Always run unit tests before landing UI changes.";
      state.saveNote = "Saved a moment ago";
    });

    render(
      <SettingsScreen
        ready={false}
        settingsDomain="general"
        settings={settings}
        onDomainChange={vi.fn()}
        onBackToSession={vi.fn()}
        onDeveloperInstructionsChange={vi.fn()}
        onStartMcpChat={vi.fn()}
        controller={buildController()}
      />,
    );

    expect(screen.getByText("Developer instructions")).toBeInTheDocument();
    expect(screen.getByText("Origin workspace")).toBeInTheDocument();
    expect(screen.getByText("Version v2")).toBeInTheDocument();
    expect(screen.getByText("Instruction editor")).toBeInTheDocument();
    expect(screen.getAllByText("Saved a moment ago").length).toBeGreaterThan(0);
  });

  it("renders the appearance editor and routes edits through the controller", async () => {
    const user = userEvent.setup();
    const controller = buildController();

    render(
      <SettingsScreen
        ready={false}
        settingsDomain="appearance"
        settings={buildSettingsState()}
        onDomainChange={vi.fn()}
        onBackToSession={vi.fn()}
        onDeveloperInstructionsChange={vi.fn()}
        onStartMcpChat={vi.fn()}
        controller={controller}
      />,
    );

    expect(screen.getByText("Unified desktop styling")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Light" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Dark" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "System" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Dark" }));
    await user.click(screen.getByRole("tab", { name: "Dark palette" }));
    await user.click(screen.getByRole("button", { name: "Save appearance" }));

    expect(controller.updateAppearance).toHaveBeenCalledWith({ mode: "dark" });
    expect(screen.getByRole("tab", { name: "Dark palette" })).toHaveAttribute("aria-selected", "true");
    expect(controller.saveAppearance).toHaveBeenCalledTimes(1);
  });

  it("renders MCP auth statuses from the real protocol enum", () => {
    const settings = buildSettingsState((state) => {
      state.mcp.servers = [
        { name: "oauth-server", authStatus: "oAuth", tools: {}, resources: [], resourceTemplates: [] },
        { name: "token-server", authStatus: "bearerToken", tools: {}, resources: [], resourceTemplates: [] },
        { name: "public-server", authStatus: "unsupported", tools: {}, resources: [], resourceTemplates: [] },
        { name: "login-server", authStatus: "notLoggedIn", tools: {}, resources: [], resourceTemplates: [] },
      ];
    });

    render(
      <SettingsScreen
        ready={false}
        settingsDomain="mcp"
        settings={settings}
        onDomainChange={vi.fn()}
        onBackToSession={vi.fn()}
        onDeveloperInstructionsChange={vi.fn()}
        onStartMcpChat={vi.fn()}
        controller={buildController()}
      />,
    );

    expect(screen.getByText("Embedded Browser")).toBeInTheDocument();
    expect(screen.getByText("Built-in desktop tool")).toBeInTheDocument();
    expect(screen.getByText("Connected via OAuth")).toBeInTheDocument();
    expect(screen.getByText("Connected via token")).toBeInTheDocument();
    expect(screen.getByText("No authentication")).toBeInTheDocument();
    expect(screen.getByText("Authentication required")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Connect Account" })).toHaveLength(1);
  });

  it("routes the embedded browser toggle through the dedicated controller action", async () => {
    const user = userEvent.setup();
    const controller = buildController();
    const settings = buildSettingsState((state) => {
      state.mcp.servers = [
        { name: "oauth-server", authStatus: "oAuth", tools: {}, resources: [], resourceTemplates: [] },
      ];
    });

    const { container } = render(
      <SettingsScreen
        ready={false}
        settingsDomain="mcp"
        settings={settings}
        onDomainChange={vi.fn()}
        onBackToSession={vi.fn()}
        onDeveloperInstructionsChange={vi.fn()}
        onStartMcpChat={vi.fn()}
        controller={controller}
      />,
    );

    const embeddedCard = screen.getByText("Embedded Browser").closest(".mcp-card");
    expect(embeddedCard).not.toBeNull();
    const toggle = embeddedCard?.querySelector("button.toggle36");
    expect(toggle).not.toBeNull();
    if (!toggle) {
      throw new Error("Expected embedded browser toggle button");
    }

    await user.click(toggle);

    expect(controller.setEmbeddedBrowserToolEnabled).toHaveBeenCalledWith(true);
    expect(container.querySelectorAll(".mcp-card").length).toBeGreaterThan(0);
  });

  it("renders rate-limit snapshots with plan and credits metadata", () => {
    const settings = buildSettingsState((state) => {
      state.account.account = { type: "chatgpt", email: "user@example.com", planType: "plus" };
      state.accountRateLimits.rateLimits = {
        limitId: "chatgpt-plus-primary",
        limitName: "5 hours",
        primary: { usedPercent: 85, windowDurationMins: 300, resetsAt: new Date("2026-03-06T15:13:00Z").getTime() },
        secondary: { usedPercent: 20, windowDurationMins: 10080, resetsAt: new Date("2026-03-12T00:00:00Z").getTime() },
        credits: { hasCredits: true, unlimited: false, balance: "$12.34" },
        planType: "plus",
      };
      state.accountRateLimits.rateLimitsByLimitId = {
        weekly: {
          limitId: "weekly",
          limitName: "1 week",
          primary: { usedPercent: 95, windowDurationMins: 10080, resetsAt: new Date("2026-03-12T00:00:00Z").getTime() },
          secondary: null,
          credits: null,
          planType: "plus",
        },
      };
    });

    render(
      <SettingsScreen
        ready={false}
        settingsDomain="account"
        settings={settings}
        onDomainChange={vi.fn()}
        onBackToSession={vi.fn()}
        onDeveloperInstructionsChange={vi.fn()}
        onStartMcpChat={vi.fn()}
        controller={buildController()}
      />,
    );

    expect(screen.getAllByText("5 hours").length).toBeGreaterThan(0);
    expect(screen.getByText("Plan Plus | chatgpt-plus-primary")).toBeInTheDocument();
    expect(screen.getByText("Credits")).toBeInTheDocument();
    expect(screen.getByText("$12.34")).toBeInTheDocument();
    expect(screen.getAllByText("1 week").length).toBeGreaterThan(0);
  });

  it("renders BYOK provider summaries and keeps the raw editor behind the advanced toggle", async () => {
    const user = userEvent.setup();
    const settings = buildSettingsState((state) => {
      state.modelsByok.supportedProviders = [
        {
          vendor: "openai",
          displayName: "OpenAI",
          defaultModelSlug: "openai:gpt-5",
          wireApi: "responses",
          apiKeyEnvKeys: ["OPENAI_API_KEY"],
          baseUrlEnvKeys: [],
          versionEnvKeys: [],
          requiresApiKey: true,
          requiresBaseUrl: false,
        },
        {
          vendor: "anthropic",
          displayName: "Anthropic",
          defaultModelSlug: "anthropic:claude-3-7-sonnet",
          wireApi: "anthropic_messages",
          apiKeyEnvKeys: ["ANTHROPIC_API_KEY"],
          baseUrlEnvKeys: [],
          versionEnvKeys: [],
          requiresApiKey: true,
          requiresBaseUrl: false,
        },
      ];
      state.modelsByok.contentDraft = 'ANTHROPIC_API_KEY = "secret"\n';
      state.modelsByok.providerVerify = {
        anthropic: {
          verifying: false,
          ok: false,
          status: 401,
          message: "Unauthorized",
          modelSlug: "anthropic:claude-3-7-sonnet",
          lastCheckedAt: null,
        },
      };
      state.modelsByok.selectedFileName = ".env.local";
      state.modelsByok.activeFileName = ".env.active";
    });

    render(
      <SettingsScreen
        ready={false}
        settingsDomain="models"
        settings={settings}
        onDomainChange={vi.fn()}
        onBackToSession={vi.fn()}
        onDeveloperInstructionsChange={vi.fn()}
        onStartMcpChat={vi.fn()}
        controller={buildController()}
      />,
    );

    expect(screen.getByText("Missing credentials")).toBeInTheDocument();
    expect(screen.getByText("Verify failed (401)")).toBeInTheDocument();
    expect(screen.getByText("Unauthorized")).toBeInTheDocument();
    expect(screen.getByText("Configured")).toBeInTheDocument();
    expect(screen.getByText("ANTHROPIC_API_KEY")).toBeInTheDocument();
    expect(screen.getByText("Selected file: .env.local")).toBeInTheDocument();
    expect(screen.getByText("Active file: .env.active")).toBeInTheDocument();
    expect(screen.queryByDisplayValue('ANTHROPIC_API_KEY = "secret"\n')).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Advanced environment file" }));

    expect(screen.getByRole("textbox")).toHaveValue('ANTHROPIC_API_KEY = "secret"\n');
  });
});
