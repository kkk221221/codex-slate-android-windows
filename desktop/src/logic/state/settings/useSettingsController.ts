import { useCallback, useMemo } from "react";
import { parseErrorMessage } from "../eventFlow";
import type {
  AppAction,
  AppState,
  LocalEnvironmentStateFile,
  ModelByokProviderContractState,
  SkillsScanTarget,
} from "../appTypes";
import type { AppearanceSettings } from "../../../shared/appearance";

export interface UseSettingsControllerParams {
  state: AppState;
  dispatch: (action: AppAction) => void;
  ready: boolean;
}

export interface McpExecutableServerConfigInput {
  name: string;
  command: string;
  args?: string[];
  cwd?: string | null;
  env?: Record<string, string>;
  enabled?: boolean;
}

export interface SkillsLoadOptions {
  forceReload?: boolean;
}

export interface SkillsScanTargetInput {
  cwd: string;
  extraUserRoots?: string[];
}

export interface SettingsControllerApi {
  loadSettingsConfig: () => Promise<void>;
  saveDeveloperInstructions: () => Promise<void>;
  loadAppearance: () => Promise<void>;
  updateAppearance: (patch: Partial<AppearanceSettings>) => void;
  saveAppearance: () => Promise<void>;
  loadMcpServers: () => Promise<void>;
  reloadMcpServers: () => Promise<void>;
  setEmbeddedBrowserToolEnabled: (enabled: boolean) => Promise<void>;
  setMcpServerEnabled: (name: string, enabled: boolean) => Promise<void>;
  loginMcpServerOauth: (name: string) => Promise<void>;
  addMcpLocalExecutableServer: (input: McpExecutableServerConfigInput) => Promise<void>;
  setSkillsScanTargets: (scanTargets: SkillsScanTargetInput[]) => void;
  loadSkills: (options?: SkillsLoadOptions) => Promise<void>;
  setSkillEnabled: (path: string, enabled: boolean) => Promise<void>;
  loadAccount: () => Promise<void>;
  startAccountBrowserLogin: () => Promise<void>;
  logoutAccount: () => Promise<void>;
  loadAccountRateLimits: () => Promise<void>;
  loadModelsByok: (fileName?: string) => Promise<void>;
  selectModelsByokFile: (fileName: string) => Promise<void>;
  setModelsByokDraft: (contentDraft: string) => void;
  saveModelsByok: () => Promise<void>;
  applyModelsByokActiveFile: (fileName: string) => Promise<void>;
  verifyModelsByokProvider: (vendor: string, modelSlug?: string | null) => Promise<void>;
  dismissConfigWarning: (summary: string) => void;
  dismissDeprecationNotice: (summary: string) => void;
  dismissMcpOauth: (name: string) => void;
}

function trimToNull(value: string | null | undefined): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normalizeFileList(files: Array<{ fileName: string; isDefault: boolean }>): LocalEnvironmentStateFile[] {
  return [...files].sort((left, right) => {
    if (left.isDefault && !right.isDefault) {
      return -1;
    }
    if (!left.isDefault && right.isDefault) {
      return 1;
    }
    return left.fileName.localeCompare(right.fileName);
  });
}

function resolvePreferredFileName(
  files: LocalEnvironmentStateFile[],
  preferred?: string,
): string {
  if (preferred && files.some((file) => file.fileName === preferred)) {
    return preferred;
  }
  const defaultFile = files.find((file) => file.isDefault);
  if (defaultFile) {
    return defaultFile.fileName;
  }
  return files[0]?.fileName ?? "default.toml";
}

function normalizeByokProviders(
  providers: Array<{
    vendor: string;
    displayName: string;
    defaultModelSlug: string;
    wireApi: "responses" | "anthropic_messages";
    apiKeyEnvKeys: string[];
    baseUrlEnvKeys: string[];
    versionEnvKeys: string[];
    requiresApiKey: boolean;
    requiresBaseUrl: boolean;
  }>,
): ModelByokProviderContractState[] {
  return [...providers].sort((left, right) => left.defaultModelSlug.localeCompare(right.defaultModelSlug));
}

function normalizeSkillsScanTargets(scanTargets: SkillsScanTargetInput[]): SkillsScanTarget[] {
  const normalized: SkillsScanTarget[] = [];
  for (const target of scanTargets) {
    const cwd = target.cwd.trim();
    if (!cwd) {
      continue;
    }
    const uniqueRoots = new Set<string>();
    const extraUserRoots: string[] = [];
    for (const root of target.extraUserRoots ?? []) {
      const normalizedRoot = root.trim();
      if (!normalizedRoot || uniqueRoots.has(normalizedRoot)) {
        continue;
      }
      uniqueRoots.add(normalizedRoot);
      extraUserRoots.push(normalizedRoot);
    }
    normalized.push({ cwd, extraUserRoots });
  }
  return normalized;
}

function isAbsolutePath(path: string): boolean {
  return /^(?:[A-Za-z]:[\\/]|\\\\|\/)/.test(path);
}

export function useSettingsController({
  state,
  dispatch,
  ready,
}: UseSettingsControllerParams): SettingsControllerApi {
  const loadSettingsConfig = useCallback(async () => {
    if (!ready) {
      return;
    }
    dispatch({ type: "settings/load/start" });
    try {
      const [configResponse, requirements] = await Promise.all([
        window.codex.readConfig({ includeLayers: false }),
        window.codex.readConfigRequirements(),
      ]);
      dispatch({
        type: "settings/load/success",
        config: configResponse.config,
        requirements: requirements.requirements,
        configVersionHint: configResponse.layers?.[0]?.version ?? null,
        originHint: configResponse.layers?.[0]?.name.type ?? null,
      });
    } catch (error) {
      dispatch({
        type: "settings/load/error",
        error: parseErrorMessage(error),
      });
    }
  }, [dispatch, ready]);

  const saveDeveloperInstructions = useCallback(async () => {
    if (!ready) {
      return;
    }
    dispatch({ type: "settings/save/start" });
    try {
      await window.codex.writeConfigEdits({
        edits: [
          {
            keyPath: "developer_instructions",
            value: state.settings.developerInstructionsDraft,
            mergeStrategy: "replace",
          },
        ],
        expectedVersion: state.settings.configVersionHint,
      });
      dispatch({
        type: "settings/save/success",
        note: "Saved developer instructions",
        savedValue: state.settings.developerInstructionsDraft,
      });
    } catch (error) {
      dispatch({
        type: "settings/save/error",
        error: parseErrorMessage(error),
      });
    }
  }, [dispatch, ready, state.settings.configVersionHint, state.settings.developerInstructionsDraft]);

  const loadAppearance = useCallback(async () => {
    dispatch({ type: "settings/appearance/load/start" });
    try {
      const appearance = await window.codex.readAppearanceSettings();
      dispatch({
        type: "settings/appearance/load/success",
        appearance,
      });
    } catch (error) {
      dispatch({
        type: "settings/appearance/load/error",
        error: parseErrorMessage(error),
      });
    }
  }, [dispatch]);

  const updateAppearance = useCallback((patch: Partial<AppearanceSettings>) => {
    dispatch({
      type: "settings/appearance/update",
      patch,
    });
  }, [dispatch]);

  const saveAppearance = useCallback(async () => {
    dispatch({ type: "settings/appearance/save/start" });
    try {
      const appearance = await window.codex.writeAppearanceSettings(
        state.settings.appearance.data,
      );
      dispatch({
        type: "settings/appearance/save/success",
        appearance,
        note: "Saved appearance settings",
      });
    } catch (error) {
      dispatch({
        type: "settings/appearance/save/error",
        error: parseErrorMessage(error),
      });
    }
  }, [dispatch, state.settings.appearance.data]);

  const loadMcpServers = useCallback(async () => {
    if (!ready) {
      return;
    }
    dispatch({ type: "settings/mcp/load/start" });
    try {
      const servers: AppState["settings"]["mcp"]["servers"] = [];
      const seenCursors = new Set<string>();
      let cursor: string | null = null;
      let pageCount = 0;
      do {
        const response = await window.codex.listMcpServerStatus({
          ...(cursor ? { cursor } : {}),
          limit: 100,
        });
        dispatch({
          type: "settings/mcp/load/success",
          servers: response.data,
          nextCursor: response.nextCursor,
          append: cursor !== null,
        });
        servers.push(...response.data);
        cursor = response.nextCursor;
        pageCount += 1;
        if (cursor) {
          if (seenCursors.has(cursor)) {
            throw new Error(`MCP server status pagination loop detected (cursor repeated): ${cursor}`);
          }
          seenCursors.add(cursor);
        }
        if (pageCount > 50) {
          throw new Error("MCP server status pagination exceeded 50 pages");
        }
      } while (cursor);
    } catch (error) {
      dispatch({
        type: "settings/mcp/load/error",
        error: parseErrorMessage(error),
      });
    }
  }, [dispatch, ready]);

  const reloadMcpServers = useCallback(async () => {
    if (!ready) {
      return;
    }
    dispatch({ type: "settings/mcp/reload/start" });
    try {
      await window.codex.reloadMcpServerConfig();
      dispatch({ type: "settings/mcp/reload/success", note: "MCP config reloaded" });
      await loadMcpServers();
    } catch (error) {
      dispatch({
        type: "settings/mcp/reload/error",
        error: parseErrorMessage(error),
      });
    }
  }, [dispatch, loadMcpServers, ready]);

  const setEmbeddedBrowserToolEnabled = useCallback(async (enabled: boolean) => {
    if (!ready) {
      return;
    }
    await window.codex.writeConfigEdits({
      edits: [
        {
          keyPath: "desktop.embedded_browser.enabled",
          value: enabled,
          mergeStrategy: "upsert",
        },
      ],
    });
    await loadSettingsConfig();
  }, [loadSettingsConfig, ready]);

  const setMcpServerEnabled = useCallback(async (name: string, enabled: boolean) => {
    if (!ready) {
      return;
    }
    await window.codex.writeConfigEdits({
      edits: [
        {
          keyPath: `mcp_servers.${name}.enabled`,
          value: enabled,
          mergeStrategy: "upsert",
        },
      ],
    });
    await loadSettingsConfig();
    await reloadMcpServers();
  }, [loadSettingsConfig, ready, reloadMcpServers]);

  const loginMcpServerOauth = useCallback(async (name: string) => {
    if (!ready) {
      return;
    }
    dispatch({ type: "settings/mcp/oauth/start", name });
    try {
      const response = await window.codex.loginMcpServerOauth({ name });
      await window.codex.openExternal(response.authorizationUrl);
    } catch (error) {
      dispatch({
        type: "settings/mcp/oauth/completed",
        name,
        success: false,
        error: parseErrorMessage(error),
        timestamp: Date.now(),
      });
      throw error;
    }
  }, [dispatch, ready]);

  const addMcpLocalExecutableServer = useCallback(async (input: McpExecutableServerConfigInput) => {
    if (!ready) {
      return;
    }
    const name = trimToNull(input.name);
    const command = trimToNull(input.command);
    if (!name || !command) {
      throw new Error("MCP local executable requires name and command");
    }

    const args = (input.args ?? []).map((item) => item.trim()).filter((item) => item.length > 0);
    const env = input.env ?? {};
    const normalizedEnv: Record<string, string> = {};
    for (const [key, value] of Object.entries(env)) {
      const envKey = key.trim();
      if (!envKey) {
        continue;
      }
      normalizedEnv[envKey] = String(value);
    }

    await window.codex.writeConfigEdits({
      edits: [
        {
          keyPath: `mcp_servers.${name}`,
          value: {
            enabled: input.enabled ?? true,
            command,
            ...(args.length > 0 ? { args } : {}),
            ...(trimToNull(input.cwd) ? { cwd: trimToNull(input.cwd) } : {}),
            ...(Object.keys(normalizedEnv).length > 0 ? { env: normalizedEnv } : {}),
          },
          mergeStrategy: "upsert",
        },
      ],
    });

    await loadSettingsConfig();
    await reloadMcpServers();
  }, [loadSettingsConfig, ready, reloadMcpServers]);

  const setSkillsScanTargets = useCallback((scanTargets: SkillsScanTargetInput[]) => {
    dispatch({
      type: "settings/skills/scanTargets",
      scanTargets: normalizeSkillsScanTargets(scanTargets),
    });
  }, [dispatch]);

  const loadSkills = useCallback(async (options?: SkillsLoadOptions) => {
    if (!ready) {
      return;
    }
    const forceReload = options?.forceReload ?? false;
    dispatch({
      type: "settings/skills/load/start",
      forceReload,
    });
    try {
      let scanTargets = state.settings.skills.scanTargets;
      if (scanTargets.length === 0) {
        const workspace = await window.codex.readWorkspacePaths();
        scanTargets = [{ cwd: workspace.cwd, extraUserRoots: [] }];
        dispatch({
          type: "settings/skills/scanTargets",
          scanTargets,
        });
      }

      const cwds = scanTargets.map((target) => target.cwd);
      const perCwdExtraUserRoots = scanTargets
        .filter((target) => target.extraUserRoots.length > 0)
        .map((target) => {
          for (const root of target.extraUserRoots) {
            if (!isAbsolutePath(root)) {
              throw new Error(`Skills extra root must be absolute: ${root}`);
            }
          }
          return {
            cwd: target.cwd,
            extraUserRoots: target.extraUserRoots,
          };
        });

      const response = await window.codex.listSkills({
        ...(cwds.length > 0 ? { cwds } : {}),
        forceReload,
        ...(perCwdExtraUserRoots.length > 0 ? { perCwdExtraUserRoots } : {}),
      });
      dispatch({
        type: "settings/skills/load/success",
        data: response.data,
      });
    } catch (error) {
      dispatch({
        type: "settings/skills/load/error",
        error: parseErrorMessage(error),
      });
    }
  }, [dispatch, ready, state.settings.skills.scanTargets]);

  const setSkillEnabled = useCallback(async (path: string, enabled: boolean) => {
    if (!ready) {
      return;
    }
    dispatch({ type: "settings/skills/toggle/start", path });
    try {
      const response = await window.codex.writeSkillsConfig({
        path,
        enabled,
      });
      dispatch({
        type: "settings/skills/toggle/success",
        path,
        effectiveEnabled: response.effectiveEnabled,
      });
    } catch (error) {
      dispatch({
        type: "settings/skills/toggle/error",
        path,
        error: parseErrorMessage(error),
      });
    }
  }, [dispatch, ready]);

  const loadAccount = useCallback(async () => {
    if (!ready) {
      return;
    }
    dispatch({ type: "settings/account/load/start" });
    try {
      const response = await window.codex.readAccount({ refreshToken: false });
      dispatch({
        type: "settings/account/load/success",
        account: response.account,
        requiresOpenaiAuth: response.requiresOpenaiAuth,
      });
    } catch (error) {
      dispatch({
        type: "settings/account/load/error",
        error: parseErrorMessage(error),
      });
    }
  }, [dispatch, ready]);

  const startAccountBrowserLogin = useCallback(async () => {
    if (!ready) {
      return;
    }
    dispatch({ type: "settings/account/login/start" });
    try {
      const response = await window.codex.request("account/login/start", {
        type: "chatgpt",
      });
      if (response.type !== "chatgpt") {
        throw new Error(`Unexpected account login flow: ${response.type}`);
      }
      await window.codex.openExternal(response.authUrl);
    } catch (error) {
      dispatch({
        type: "settings/account/login/completed",
        loginId: null,
        success: false,
        error: parseErrorMessage(error),
      });
      throw error;
    }
  }, [dispatch, ready]);

  const loadAccountRateLimits = useCallback(async () => {
    if (!ready) {
      return;
    }
    dispatch({ type: "settings/account/rateLimits/load/start" });
    try {
      const response = await window.codex.readAccountRateLimits();
      dispatch({
        type: "settings/account/rateLimits/load/success",
        rateLimits: response.rateLimits,
        rateLimitsByLimitId: Object.fromEntries(
          Object.entries(response.rateLimitsByLimitId ?? {}).filter(
            (entry): entry is [string, typeof response.rateLimits] => entry[1] !== undefined,
          ),
        ),
      });
    } catch (error) {
      dispatch({
        type: "settings/account/rateLimits/load/error",
        error: parseErrorMessage(error),
      });
    }
  }, [dispatch, ready]);

  const logoutAccount = useCallback(async () => {
    if (!ready) {
      return;
    }
    dispatch({ type: "settings/account/login/start" });
    try {
      await window.codex.request("account/logout", undefined);
      dispatch({
        type: "settings/account/login/completed",
        loginId: null,
        success: true,
        error: null,
      });
      await Promise.all([loadAccount(), loadAccountRateLimits()]);
    } catch (error) {
      dispatch({
        type: "settings/account/login/completed",
        loginId: null,
        success: false,
        error: parseErrorMessage(error),
      });
      throw error;
    }
  }, [dispatch, loadAccount, loadAccountRateLimits, ready]);

  const loadModelsByok = useCallback(async (fileName?: string) => {
    if (!ready) {
      return;
    }
    dispatch({ type: "settings/modelsByok/load/start" });
    try {
      const [filesResponse, activeFileName, providers] = await Promise.all([
        window.codex.listLocalEnvironments(),
        window.codex.readActiveLocalEnvironment(),
        window.codex.listModelsByokSupportedProviders(),
      ]);
      const files = normalizeFileList(filesResponse);
      const selectedFileName = resolvePreferredFileName(
        files,
        fileName ?? state.settings.modelsByok.selectedFileName,
      );
      const contentDraft = await window.codex.readLocalEnvironment({ fileName: selectedFileName });
      dispatch({
        type: "settings/modelsByok/load/success",
        files,
        selectedFileName,
        activeFileName,
        contentDraft,
        supportedProviders: normalizeByokProviders(providers),
      });
    } catch (error) {
      dispatch({
        type: "settings/modelsByok/load/error",
        error: parseErrorMessage(error),
      });
    }
  }, [dispatch, ready, state.settings.modelsByok.selectedFileName]);

  const selectModelsByokFile = useCallback(async (fileName: string) => {
    dispatch({ type: "settings/modelsByok/selectFile", fileName });
    await loadModelsByok(fileName);
  }, [dispatch, loadModelsByok]);

  const setModelsByokDraft = useCallback((contentDraft: string) => {
    dispatch({
      type: "settings/modelsByok/draft",
      contentDraft,
    });
  }, [dispatch]);

  const saveModelsByok = useCallback(async () => {
    if (!ready) {
      return;
    }
    dispatch({ type: "settings/modelsByok/save/start" });
    try {
      const fileName = state.settings.modelsByok.selectedFileName;
      const contentDraft = state.settings.modelsByok.contentDraft;
      await window.codex.writeLocalEnvironment({
        fileName,
        content: contentDraft,
      });
      dispatch({
        type: "settings/modelsByok/save/success",
        fileName,
        contentDraft,
      });
      await loadModelsByok(fileName);
    } catch (error) {
      dispatch({
        type: "settings/modelsByok/save/error",
        error: parseErrorMessage(error),
      });
    }
  }, [dispatch, loadModelsByok, ready, state.settings.modelsByok.contentDraft, state.settings.modelsByok.selectedFileName]);

  const applyModelsByokActiveFile = useCallback(async (fileName: string) => {
    if (!ready) {
      return;
    }
    dispatch({ type: "settings/modelsByok/active/apply/start", fileName });
    try {
      const appliedFile = await window.codex.applyActiveLocalEnvironment({ fileName });
      dispatch({ type: "settings/modelsByok/active/apply/success", fileName: appliedFile });
      await loadModelsByok(appliedFile);
    } catch (error) {
      dispatch({
        type: "settings/modelsByok/active/apply/error",
        error: parseErrorMessage(error),
      });
    }
  }, [dispatch, loadModelsByok, ready]);

  const verifyModelsByokProvider = useCallback(async (vendor: string, modelSlug?: string | null) => {
    if (!ready) {
      return;
    }
    dispatch({ type: "settings/modelsByok/providerVerify/start", vendor });
    try {
      const result = await window.codex.verifyModelsByokProvider({ vendor, modelSlug });
      if (result.ok) {
        dispatch({
          type: "settings/modelsByok/providerVerify/success",
          vendor,
          modelSlug: result.modelSlug,
          status: result.status,
          message: result.message,
        });
        return;
      }
      dispatch({
        type: "settings/modelsByok/providerVerify/error",
        vendor,
        modelSlug: result.modelSlug,
        status: result.status,
        error: result.message,
      });
    } catch (error) {
      dispatch({
        type: "settings/modelsByok/providerVerify/error",
        vendor,
        modelSlug: modelSlug ?? null,
        status: null,
        error: parseErrorMessage(error),
      });
    }
  }, [dispatch, ready]);

  const dismissConfigWarning = useCallback(
    (summary: string) => {
      dispatch({ type: "settings/configWarning/dismiss", summary });
    },
    [dispatch],
  );

  const dismissDeprecationNotice = useCallback(
    (summary: string) => {
      dispatch({ type: "settings/deprecationNotice/dismiss", summary });
    },
    [dispatch],
  );

  const dismissMcpOauth = useCallback(
    (name: string) => {
      dispatch({ type: "settings/mcp/oauth/dismiss", name });
    },
    [dispatch],
  );

  return useMemo(
    () => ({
      loadSettingsConfig,
      saveDeveloperInstructions,
      loadAppearance,
      updateAppearance,
      saveAppearance,
      loadMcpServers,
      reloadMcpServers,
      setEmbeddedBrowserToolEnabled,
      setMcpServerEnabled,
      loginMcpServerOauth,
      addMcpLocalExecutableServer,
      setSkillsScanTargets,
      loadSkills,
      setSkillEnabled,
      loadAccount,
      startAccountBrowserLogin,
      logoutAccount,
      loadAccountRateLimits,
      loadModelsByok,
      selectModelsByokFile,
      setModelsByokDraft,
      saveModelsByok,
      applyModelsByokActiveFile,
      verifyModelsByokProvider,
      dismissConfigWarning,
      dismissDeprecationNotice,
      dismissMcpOauth,
    }),
    [
      addMcpLocalExecutableServer,
      applyModelsByokActiveFile,
      dismissConfigWarning,
      dismissDeprecationNotice,
      dismissMcpOauth,
      loadAppearance,
      loadAccount,
      loadAccountRateLimits,
      loadMcpServers,
      loadModelsByok,
      loadSettingsConfig,
      loadSkills,
      loginMcpServerOauth,
      logoutAccount,
      reloadMcpServers,
      saveDeveloperInstructions,
      saveAppearance,
      saveModelsByok,
      selectModelsByokFile,
      setEmbeddedBrowserToolEnabled,
      setMcpServerEnabled,
      setModelsByokDraft,
      setSkillEnabled,
      setSkillsScanTargets,
      updateAppearance,
      startAccountBrowserLogin,
      verifyModelsByokProvider,
    ],
  );
}

