import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createInitialState } from "../appReducer";
import type { AppAction } from "../appTypes";
import { useSettingsController } from "../settings/useSettingsController";

describe("useSettingsController", () => {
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

    window.codex = {
      writeLocalEnvironment,
      listLocalEnvironments,
      readLocalEnvironment,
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
});
