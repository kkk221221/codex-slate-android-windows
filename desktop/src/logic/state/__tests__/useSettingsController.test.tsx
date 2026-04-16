import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createInitialState } from "../appReducer";
import type { AppAction } from "../appTypes";
import { useSettingsController } from "../settings/useSettingsController";

describe("useSettingsController", () => {
  it("loads appearance settings and persists updates", async () => {
    const dispatch = vi.fn<(action: AppAction) => void>();
    const state = createInitialState();
    const appearance = {
      ...state.settings.appearance.data,
      mode: "dark" as const,
      contrast: 68,
      translucentSidebar: false,
    };
    const readAppearanceSettings = vi.fn(async () => appearance);
    const writeAppearanceSettings = vi.fn(async (next: typeof appearance) => next);

    window.codex = {
      readAppearanceSettings,
      writeAppearanceSettings,
    } as unknown as Window["codex"];

    const hook = renderHook(() => useSettingsController({ state, dispatch, ready: true }));

    await act(async () => {
      await hook.result.current.loadAppearance();
    });

    expect(readAppearanceSettings).toHaveBeenCalledTimes(1);
    expect(
      dispatch.mock.calls.some(([action]) => action.type === "settings/appearance/load/success"),
    ).toBe(true);

    act(() => {
      hook.result.current.updateAppearance({ contrast: 72, translucentSidebar: true });
    });

    expect(
      dispatch.mock.calls.some(([action]) => action.type === "settings/appearance/update"),
    ).toBe(true);

    await act(async () => {
      await hook.result.current.saveAppearance();
    });

    expect(writeAppearanceSettings).toHaveBeenCalled();
    expect(
      dispatch.mock.calls.some(([action]) => action.type === "settings/appearance/save/success"),
    ).toBe(true);
  });

  it("loads mcp servers and dispatches success actions", async () => {
    const dispatch = vi.fn<(action: AppAction) => void>();
    const state = createInitialState();

    window.codex = {
      listMcpServerStatus: vi.fn(async () => ({
        data: [{ name: "github", tools: {}, resources: [], resourceTemplates: [], authStatus: "authorized" }],
        nextCursor: null,
      })),
    } as unknown as Window["codex"];

    const hook = renderHook(() => useSettingsController({ state, dispatch, ready: true }));

    await act(async () => {
      await hook.result.current.loadMcpServers();
    });

    expect(dispatch).toHaveBeenCalledWith({ type: "settings/mcp/load/start" });
    expect(
      dispatch.mock.calls.some(([action]) => action.type === "settings/mcp/load/success"),
    ).toBe(true);
  });

  it("saves models byok content to selected environment file", async () => {
    const dispatch = vi.fn<(action: AppAction) => void>();
    const state = createInitialState();
    state.settings.modelsByok.selectedFileName = "default.toml";
    state.settings.modelsByok.contentDraft = "CODEX_VENDOR_DEEPSEEK_API_KEY=test";

    const writeLocalEnvironment = vi.fn(async () => undefined);
    const listLocalEnvironments = vi.fn(async () => [
      { fileName: "default.toml", isDefault: true },
    ]);
    const readLocalEnvironment = vi.fn(async () => "CODEX_VENDOR_DEEPSEEK_API_KEY=test");
    const readActiveLocalEnvironment = vi.fn(async () => "default.toml");
    const listModelsByokSupportedProviders = vi.fn(async () => [
      {
        vendor: "deepseek",
        displayName: "DeepSeek Chat",
        defaultModelSlug: "deepseek:deepseek-chat",
        wireApi: "anthropic_messages" as const,
        apiKeyEnvKeys: ["CODEX_VENDOR_DEEPSEEK_API_KEY"],
        baseUrlEnvKeys: ["CODEX_VENDOR_DEEPSEEK_BASE_URL"],
        versionEnvKeys: ["CODEX_VENDOR_DEEPSEEK_ANTHROPIC_VERSION"],
        requiresApiKey: true,
        requiresBaseUrl: true,
      },
    ]);

    window.codex = {
      writeLocalEnvironment,
      listLocalEnvironments,
      readLocalEnvironment,
      readActiveLocalEnvironment,
      listModelsByokSupportedProviders,
    } as unknown as Window["codex"];

    const hook = renderHook(() => useSettingsController({ state, dispatch, ready: true }));

    await act(async () => {
      await hook.result.current.saveModelsByok();
    });

    expect(writeLocalEnvironment).toHaveBeenCalledWith({
      fileName: "default.toml",
      content: "CODEX_VENDOR_DEEPSEEK_API_KEY=test",
    });
    expect(
      dispatch.mock.calls.some(([action]) => action.type === "settings/modelsByok/save/success"),
    ).toBe(true);
  });

  it("loads skills using workspace cwd fallback and forceReload", async () => {
    const dispatch = vi.fn<(action: AppAction) => void>();
    const state = createInitialState();
    const listSkills = vi.fn(async () => ({
      data: [
        {
          cwd: "D:/github/codex",
          skills: [],
          errors: [],
        },
      ],
    }));
    window.codex = {
      readWorkspacePaths: vi.fn(async () => ({ cwd: "D:/github/codex", codexHome: "D:/home/.codex" })),
      listSkills,
    } as unknown as Window["codex"];

    const hook = renderHook(() => useSettingsController({ state, dispatch, ready: true }));
    await act(async () => {
      await hook.result.current.loadSkills({ forceReload: true });
    });

    expect(listSkills).toHaveBeenCalledWith({
      cwds: ["D:/github/codex"],
      forceReload: true,
    });
    expect(
      dispatch.mock.calls.some(([action]) => action.type === "settings/skills/load/success"),
    ).toBe(true);
  });

  it("writes skills enabled state and dispatches toggle success", async () => {
    const dispatch = vi.fn<(action: AppAction) => void>();
    const state = createInitialState();
    const writeSkillsConfig = vi.fn(async () => ({ effectiveEnabled: false }));
    window.codex = {
      writeSkillsConfig,
    } as unknown as Window["codex"];

    const hook = renderHook(() => useSettingsController({ state, dispatch, ready: true }));
    await act(async () => {
      await hook.result.current.setSkillEnabled("D:/skills/a/SKILL.md", false);
    });

    expect(writeSkillsConfig).toHaveBeenCalledWith({
      path: "D:/skills/a/SKILL.md",
      enabled: false,
    });
    expect(
      dispatch.mock.calls.some(([action]) => action.type === "settings/skills/toggle/success"),
    ).toBe(true);
  });

  it("loads account rate limits and dispatches success", async () => {
    const dispatch = vi.fn<(action: AppAction) => void>();
    const state = createInitialState();
    const readAccountRateLimits = vi.fn(async () => ({
      rateLimits: {
        limitId: "codex",
        limitName: "Codex",
        primary: null,
        secondary: null,
        credits: null,
        planType: null,
      },
      rateLimitsByLimitId: {
        codex: {
          limitId: "codex",
          limitName: "Codex",
          primary: null,
          secondary: null,
          credits: null,
          planType: null,
        },
      },
    }));
    window.codex = {
      readAccountRateLimits,
    } as unknown as Window["codex"];

    const hook = renderHook(() => useSettingsController({ state, dispatch, ready: true }));
    await act(async () => {
      await hook.result.current.loadAccountRateLimits();
    });

    expect(readAccountRateLimits).toHaveBeenCalledTimes(1);
    expect(
      dispatch.mock.calls.some(([action]) => action.type === "settings/account/rateLimits/load/success"),
    ).toBe(true);
  });

  it("applies selected BYOK environment file and refreshes state", async () => {
    const dispatch = vi.fn<(action: AppAction) => void>();
    const state = createInitialState();
    state.settings.modelsByok.selectedFileName = "team.toml";
    const applyActiveLocalEnvironment = vi.fn(async () => "team.toml");
    window.codex = {
      applyActiveLocalEnvironment,
      listLocalEnvironments: vi.fn(async () => [
        { fileName: "default.toml", isDefault: true },
        { fileName: "team.toml", isDefault: false },
      ]),
      readActiveLocalEnvironment: vi.fn(async () => "team.toml"),
      listModelsByokSupportedProviders: vi.fn(async () => []),
      readLocalEnvironment: vi.fn(async () => "CODEX_VENDOR_QWEN_API_KEY=test"),
    } as unknown as Window["codex"];

    const hook = renderHook(() => useSettingsController({ state, dispatch, ready: true }));
    await act(async () => {
      await hook.result.current.applyModelsByokActiveFile("team.toml");
    });

    expect(applyActiveLocalEnvironment).toHaveBeenCalledWith({ fileName: "team.toml" });
    expect(
      dispatch.mock.calls.some(([action]) => action.type === "settings/modelsByok/active/apply/success"),
    ).toBe(true);
    expect(
      dispatch.mock.calls.some(([action]) => action.type === "settings/modelsByok/load/success"),
    ).toBe(true);
  });

  it("verifies BYOK provider and dispatches success", async () => {
    const dispatch = vi.fn<(action: AppAction) => void>();
    const state = createInitialState();
    const verifyModelsByokProvider = vi.fn(async () => ({
      vendor: "deepseek",
      modelSlug: "deepseek:deepseek-chat",
      ok: true,
      status: 200,
      message: "Provider verify succeeded",
    }));
    window.codex = {
      verifyModelsByokProvider,
    } as unknown as Window["codex"];

    const hook = renderHook(() => useSettingsController({ state, dispatch, ready: true }));
    await act(async () => {
      await hook.result.current.verifyModelsByokProvider("deepseek");
    });

    expect(verifyModelsByokProvider).toHaveBeenCalledWith({
      vendor: "deepseek",
      modelSlug: undefined,
    });
    expect(
      dispatch.mock.calls.some(([action]) => action.type === "settings/modelsByok/providerVerify/success"),
    ).toBe(true);
  });
});
