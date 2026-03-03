import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useSettingsEffects } from "../../ui/settings/effects/useSettingsEffects";

describe("useSettingsEffects", () => {
  it("routes openExternal, reloadMcp and settings reload through a unified effects entry", async () => {
    const openExternal = vi.fn().mockResolvedValue(undefined);
    const reloadMcpServerConfig = vi.fn().mockResolvedValue(undefined);
    window.codex = {
      openExternal,
      reloadMcpServerConfig,
    } as unknown as Window["codex"];

    const clearDomainMessage = vi.fn();
    const setDomainSaving = vi.fn();
    const setDomainSuccess = vi.fn();
    const setDomainFailure = vi.fn();
    const onInvalidateSettingsQuery = vi.fn().mockResolvedValue(undefined);
    const reloadConfig = vi.fn().mockResolvedValue(undefined);
    const reloadMcpStatus = vi.fn().mockResolvedValue(undefined);

    const { result } = renderHook(() =>
      useSettingsEffects({
        clearDomainMessage,
        setDomainSaving,
        setDomainSuccess,
        setDomainFailure,
        onInvalidateSettingsQuery,
      }),
    );

    await act(async () => {
      await result.current.openExternal({
        domain: "apps",
        url: "https://example.test/install",
        successNote: "Opened install URL.",
      });
    });

    expect(clearDomainMessage).toHaveBeenCalledWith("apps");
    expect(setDomainSaving).toHaveBeenCalledWith("apps", true);
    expect(setDomainSaving).toHaveBeenCalledWith("apps", false);
    expect(openExternal).toHaveBeenCalledWith("https://example.test/install");
    expect(setDomainSuccess).toHaveBeenCalledWith("apps", "Opened install URL.");
    expect(setDomainFailure).not.toHaveBeenCalled();

    setDomainSaving.mockClear();
    clearDomainMessage.mockClear();
    setDomainSuccess.mockClear();

    await act(async () => {
      await result.current.reloadMcp({
        reloadConfig,
        reloadMcpStatus,
      });
    });

    expect(clearDomainMessage).toHaveBeenCalledWith("mcp");
    expect(setDomainSaving).toHaveBeenCalledWith("mcp", true);
    expect(setDomainSaving).toHaveBeenCalledWith("mcp", false);
    expect(reloadMcpServerConfig).toHaveBeenCalledTimes(1);
    expect(reloadConfig).toHaveBeenCalledTimes(1);
    expect(reloadMcpStatus).toHaveBeenCalledTimes(1);
    expect(onInvalidateSettingsQuery).toHaveBeenCalledTimes(1);
    expect(setDomainSuccess).toHaveBeenCalledWith("mcp", "Reloaded MCP config.");

    await act(async () => {
      await result.current.reloadSettings();
    });
    expect(onInvalidateSettingsQuery).toHaveBeenCalledTimes(2);
  });

  it("uses unified failure strategy for external-open errors", async () => {
    window.codex = {
      openExternal: vi.fn().mockRejectedValue(new Error("open failed")),
      reloadMcpServerConfig: vi.fn().mockResolvedValue(undefined),
    } as unknown as Window["codex"];

    const setDomainSuccess = vi.fn();
    const setDomainFailure = vi.fn();

    const { result } = renderHook(() =>
      useSettingsEffects({
        clearDomainMessage: vi.fn(),
        setDomainSaving: vi.fn(),
        setDomainSuccess,
        setDomainFailure,
        onInvalidateSettingsQuery: vi.fn(),
      }),
    );

    await act(async () => {
      await result.current.openExternal({
        domain: "apps",
        url: "https://example.test/install",
        successNote: "Opened install URL.",
      });
    });

    expect(setDomainSuccess).not.toHaveBeenCalled();
    expect(setDomainFailure).toHaveBeenCalledWith("apps", "open failed");
  });
});
