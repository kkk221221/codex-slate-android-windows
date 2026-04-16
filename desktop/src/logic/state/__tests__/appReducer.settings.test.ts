import { describe, expect, it } from "vitest";
import { appReducer, createInitialState } from "../appReducer";
import type { AppState } from "../appTypes";
import { DEFAULT_APPEARANCE_SETTINGS } from "../../../shared/appearance";

describe("appReducer settings", () => {
  it("tracks settings domain on ui/page actions", () => {
    let state = createInitialState();

    state = appReducer(state, { type: "ui/page", page: "settings", settingsDomain: "mcp" });
    expect(state.page).toBe("settings");
    expect(state.settingsDomain).toBe("mcp");

    state = appReducer(state, { type: "ui/page", page: "settings" });
    expect(state.settingsDomain).toBe("mcp");

    state = appReducer(state, { type: "ui/page", page: "settings", settingsDomain: "skills" });
    expect(state.settingsDomain).toBe("skills");
  });

  it("handles settings load start and success", () => {
    const config = {
      developer_instructions: "follow repo conventions",
    } as AppState["settings"]["config"];

    const loading = appReducer(createInitialState(), { type: "settings/load/start" });
    expect(loading.settings.loading).toBe(true);
    expect(loading.settings.error).toBeNull();
    expect(loading.settings.saveNote).toBeNull();

    const loaded = appReducer(loading, {
      type: "settings/load/success",
      config,
      requirements: null,
      configVersionHint: "v10",
      originHint: "user",
    });

    expect(loaded.settings.loading).toBe(false);
    expect(loaded.settings.config).toBe(config);
    expect(loaded.settings.configVersionHint).toBe("v10");
    expect(loaded.settings.originHint).toBe("user");
    expect(loaded.settings.developerInstructionsDraft).toBe("follow repo conventions");
  });

  it("updates draft and persists saved developer instructions into config", () => {
    const initial = createInitialState();
    const withConfig = appReducer(initial, {
      type: "settings/load/success",
      config: { developer_instructions: "old" } as AppState["settings"]["config"],
      requirements: null,
      configVersionHint: null,
      originHint: null,
    });

    const drafted = appReducer(withConfig, {
      type: "settings/draft",
      value: "new draft",
    });
    expect(drafted.settings.developerInstructionsDraft).toBe("new draft");
    expect(drafted.settings.saveNote).toBeNull();

    const saving = appReducer(drafted, { type: "settings/save/start" });
    expect(saving.settings.saving).toBe(true);
    expect(saving.settings.error).toBeNull();

    const saved = appReducer(saving, {
      type: "settings/save/success",
      note: "saved",
      savedValue: "persisted value",
    });
    expect(saved.settings.saving).toBe(false);
    expect(saved.settings.saveNote).toBe("saved");
    expect(saved.settings.config?.developer_instructions).toBe("persisted value");
  });

  it("handles settings save error", () => {
    const initial = appReducer(createInitialState(), { type: "settings/save/start" });
    const next = appReducer(initial, {
      type: "settings/save/error",
      error: "write failed",
    });

    expect(next.settings.saving).toBe(false);
    expect(next.settings.error).toBe("write failed");
  });

  it("tracks appearance load/update/save lifecycle", () => {
    let state = createInitialState();

    state = appReducer(state, { type: "settings/appearance/load/start" });
    expect(state.settings.appearance.loading).toBe(true);
    expect(state.settings.appearance.error).toBeNull();

    state = appReducer(state, {
      type: "settings/appearance/load/success",
      appearance: DEFAULT_APPEARANCE_SETTINGS,
    });
    expect(state.settings.appearance.loading).toBe(false);
    expect(state.settings.appearance.data.mode).toBe("system");
    expect(state.settings.appearance.lastLoadedAt).not.toBeNull();

    state = appReducer(state, {
      type: "settings/appearance/update",
      patch: {
        mode: "dark",
        contrast: 60,
        translucentSidebar: false,
      },
    });
    expect(state.settings.appearance.data.mode).toBe("dark");
    expect(state.settings.appearance.data.contrast).toBe(60);
    expect(state.settings.appearance.data.translucentSidebar).toBe(false);
    expect(state.settings.appearance.saveNote).toBeNull();

    state = appReducer(state, { type: "settings/appearance/save/start" });
    expect(state.settings.appearance.saving).toBe(true);

    state = appReducer(state, {
      type: "settings/appearance/save/success",
      appearance: state.settings.appearance.data,
      note: "Saved appearance settings",
    });
    expect(state.settings.appearance.saving).toBe(false);
    expect(state.settings.appearance.lastSavedAt).not.toBeNull();
    expect(state.settings.appearance.saveNote).toBe("Saved appearance settings");
  });

  it("tracks mcp oauth pending/completion state", () => {
    let state = createInitialState();
    state = appReducer(state, {
      type: "settings/mcp/oauth/start",
      name: "github",
    });
    expect(state.settings.mcp.oauthPendingByServer.github).toBe(true);

    state = appReducer(state, {
      type: "settings/mcp/oauth/completed",
      name: "github",
      success: true,
      error: null,
      timestamp: 123,
    });
    expect(state.settings.mcp.oauthPendingByServer.github).toBe(false);
    expect(state.settings.mcp.oauthLatestByServer.github).toMatchObject({
      name: "github",
      success: true,
      error: null,
      timestamp: 123,
    });
  });

  it("tracks models byok load/save lifecycle", () => {
    let state = createInitialState();
    state = appReducer(state, { type: "settings/modelsByok/load/start" });
    expect(state.settings.modelsByok.loading).toBe(true);

    state = appReducer(state, {
      type: "settings/modelsByok/load/success",
      files: [{ fileName: "default.toml", isDefault: true }],
      selectedFileName: "default.toml",
      activeFileName: "default.toml",
      contentDraft: "CODEX_VENDOR_DEEPSEEK_API_KEY=***",
      supportedProviders: [
        {
          vendor: "deepseek",
          displayName: "DeepSeek Chat",
          defaultModelSlug: "deepseek:deepseek-chat",
          wireApi: "anthropic_messages",
          apiKeyEnvKeys: ["CODEX_VENDOR_DEEPSEEK_API_KEY"],
          baseUrlEnvKeys: ["CODEX_VENDOR_DEEPSEEK_BASE_URL"],
          versionEnvKeys: ["CODEX_VENDOR_DEEPSEEK_ANTHROPIC_VERSION"],
          requiresApiKey: true,
          requiresBaseUrl: true,
        },
      ],
    });
    expect(state.settings.modelsByok.loading).toBe(false);
    expect(state.settings.modelsByok.files).toHaveLength(1);
    expect(state.settings.modelsByok.selectedFileName).toBe("default.toml");
    expect(state.settings.modelsByok.activeFileName).toBe("default.toml");
    expect(state.settings.modelsByok.supportedProviders).toHaveLength(1);

    state = appReducer(state, { type: "settings/modelsByok/save/start" });
    expect(state.settings.modelsByok.saving).toBe(true);

    state = appReducer(state, {
      type: "settings/modelsByok/save/success",
      fileName: "default.toml",
      contentDraft: "CODEX_VENDOR_DEEPSEEK_API_KEY=next",
    });
    expect(state.settings.modelsByok.saving).toBe(false);
    expect(state.settings.modelsByok.lastAppliedAt).not.toBeNull();

    state = appReducer(state, { type: "settings/modelsByok/active/apply/start", fileName: "default.toml" });
    expect(state.settings.modelsByok.switchingActive).toBe(true);

    state = appReducer(state, {
      type: "settings/modelsByok/providerVerify/start",
      vendor: "deepseek",
    });
    expect(state.settings.modelsByok.providerVerify.deepseek?.verifying).toBe(true);

    state = appReducer(state, {
      type: "settings/modelsByok/providerVerify/success",
      vendor: "deepseek",
      modelSlug: "deepseek:deepseek-chat",
      status: 200,
      message: "ok",
    });
    expect(state.settings.modelsByok.providerVerify.deepseek?.ok).toBe(true);
  });

  it("tracks skills scan/load/toggle lifecycle", () => {
    let state = createInitialState();
    state = appReducer(state, {
      type: "settings/skills/scanTargets",
      scanTargets: [{ cwd: "D:/github/codex", extraUserRoots: ["D:/shared/skills"] }],
    });
    expect(state.settings.skills.scanTargets).toHaveLength(1);

    state = appReducer(state, { type: "settings/skills/load/start", forceReload: true });
    expect(state.settings.skills.loading).toBe(true);
    expect(state.settings.skills.reloading).toBe(true);

    state = appReducer(state, {
      type: "settings/skills/load/success",
      data: [
        {
          cwd: "D:/github/codex",
          skills: [
            {
              name: "skill-creator",
              description: "Create skill",
              path: "D:/skills/skill-creator/SKILL.md",
              scope: "user",
              enabled: true,
            },
          ],
          errors: [],
        },
      ],
    });
    expect(state.settings.skills.loading).toBe(false);
    expect(state.settings.skills.reloading).toBe(false);
    expect(state.settings.skills.data).toHaveLength(1);

    state = appReducer(state, {
      type: "settings/skills/toggle/start",
      path: "D:/skills/skill-creator/SKILL.md",
    });
    expect(state.settings.skills.writingByPath["D:/skills/skill-creator/SKILL.md"]).toBe(true);

    state = appReducer(state, {
      type: "settings/skills/toggle/success",
      path: "D:/skills/skill-creator/SKILL.md",
      effectiveEnabled: false,
    });
    expect(state.settings.skills.writingByPath["D:/skills/skill-creator/SKILL.md"]).toBe(false);
    expect(state.settings.skills.data[0]?.skills[0]?.enabled).toBe(false);
  });

  it("tracks account rate limits load and updates", () => {
    let state = createInitialState();
    state = appReducer(state, { type: "settings/account/rateLimits/load/start" });
    expect(state.settings.accountRateLimits.loading).toBe(true);

    state = appReducer(state, {
      type: "settings/account/rateLimits/load/success",
      rateLimits: {
        limitId: "codex",
        limitName: "Codex",
        primary: null,
        secondary: null,
        credits: null,
        planType: null,
      },
      rateLimitsByLimitId: {},
    });
    expect(state.settings.accountRateLimits.loading).toBe(false);
    expect(state.settings.accountRateLimits.rateLimits?.limitId).toBe("codex");

    state = appReducer(state, {
      type: "settings/account/rateLimits/updated",
      rateLimits: {
        limitId: "codex",
        limitName: "Codex",
        primary: null,
        secondary: null,
        credits: null,
        planType: null,
      },
    });
    expect(state.settings.accountRateLimits.rateLimitsByLimitId.codex?.limitName).toBe("Codex");
  });

  it("tracks app-list updates and warning/notice streams", () => {
    let state = createInitialState();
    state = appReducer(state, {
      type: "settings/apps/listUpdated",
      apps: [
        {
          id: "app-1",
          name: "Browser",
          description: "web app",
          logoUrl: null,
          logoUrlDark: null,
          distributionChannel: null,
          branding: null,
          appMetadata: null,
          labels: null,
          installUrl: null,
          isAccessible: true,
          isEnabled: true,
        },
      ],
      timestamp: 12345,
    });
    expect(state.settings.appsCatalog).toHaveLength(1);
    expect(state.settings.appsCatalog[0]?.id).toBe("app-1");
    expect(state.settings.appsCatalogUpdatedAt).toBe(12345);

    state = appReducer(state, {
      type: "settings/configWarning/upsert",
      warning: {
        summary: "Invalid model",
        details: "Unknown vendor",
        path: "config.toml",
      },
    });
    state = appReducer(state, {
      type: "settings/configWarning/upsert",
      warning: {
        summary: "Invalid model",
        details: "Unknown vendor",
        path: "config.toml",
      },
    });
    expect(state.settings.configWarnings).toHaveLength(1);

    state = appReducer(state, {
      type: "settings/deprecationNotice/upsert",
      notice: {
        summary: "wire_api=chat is deprecated",
        details: "Use responses",
      },
    });
    state = appReducer(state, {
      type: "settings/deprecationNotice/upsert",
      notice: {
        summary: "wire_api=chat is deprecated",
        details: "Use responses",
      },
    });
    expect(state.settings.deprecationNotices).toHaveLength(1);
  });
});

