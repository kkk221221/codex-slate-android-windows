import { useCallback } from "react";
import { parseErrorMessage } from "../eventFlow";
import type { AppAction, AppState, LocalEnvironmentStateFile } from "../appTypes";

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

export interface SettingsControllerApi {
  loadSettingsConfig: () => Promise<void>;
  saveDeveloperInstructions: () => Promise<void>;
  loadMcpServers: () => Promise<void>;
  reloadMcpServers: () => Promise<void>;
  setMcpServerEnabled: (name: string, enabled: boolean) => Promise<void>;
  loginMcpServerOauth: (name: string) => Promise<void>;
  addMcpLocalExecutableServer: (input: McpExecutableServerConfigInput) => Promise<void>;
  loadModelsByok: (fileName?: string) => Promise<void>;
  selectModelsByokFile: (fileName: string) => Promise<void>;
  setModelsByokDraft: (contentDraft: string) => void;
  saveModelsByok: () => Promise<void>;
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
        requirements,
        configVersionHint: configResponse.version,
        originHint: configResponse.origin,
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

  const loadMcpServers = useCallback(async () => {
    if (!ready) {
      return;
    }
    dispatch({ type: "settings/mcp/load/start" });
    try {
      const servers: AppState["settings"]["mcp"]["servers"] = [];
      let cursor: string | null = null;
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
      } while (cursor);

      if (servers.length === 0) {
        dispatch({
          type: "settings/mcp/load/success",
          servers: [],
          nextCursor: null,
          append: false,
        });
      }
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
    await reloadMcpServers();
  }, [ready, reloadMcpServers]);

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

    await reloadMcpServers();
  }, [ready, reloadMcpServers]);

  const loadModelsByok = useCallback(async (fileName?: string) => {
    if (!ready) {
      return;
    }
    dispatch({ type: "settings/modelsByok/load/start" });
    try {
      const filesResponse = await window.codex.listLocalEnvironments();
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
        contentDraft,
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

  return {
    loadSettingsConfig,
    saveDeveloperInstructions,
    loadMcpServers,
    reloadMcpServers,
    setMcpServerEnabled,
    loginMcpServerOauth,
    addMcpLocalExecutableServer,
    loadModelsByok,
    selectModelsByokFile,
    setModelsByokDraft,
    saveModelsByok,
  };
}
