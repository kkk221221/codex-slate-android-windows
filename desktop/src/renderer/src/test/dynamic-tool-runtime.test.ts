import { describe, expect, it, vi } from "vitest";
import type { CodexDesktopApi } from "../../../shared/appserver";
import {
  DESKTOP_DYNAMIC_TOOL_SPECS,
  executeDynamicToolCall,
} from "../ui/session/dynamicToolRuntime";

function createApi() {
  const execCommandMock = vi.fn(async () => ({
    exitCode: 0,
    stdout: "ok",
    stderr: "",
  }));
  const openExternalMock = vi.fn(async () => {});
  const api = {
    execCommand: execCommandMock,
    openExternal: openExternalMock,
  } as unknown as CodexDesktopApi;
  return {
    api,
    execCommandMock,
    openExternalMock,
  };
}

describe("dynamicToolRuntime", () => {
  it("exports dynamic tool specs for thread/start registration", () => {
    expect(DESKTOP_DYNAMIC_TOOL_SPECS.map((item) => item.name)).toEqual([
      "desktop.execCommand",
      "desktop.openExternal",
      "desktop.echo",
    ]);
  });

  it("returns failure response for unknown tools", async () => {
    const { api } = createApi();
    const response = await executeDynamicToolCall(
      {
        threadId: "thread-1",
        turnId: "turn-1",
        callId: "call-1",
        tool: "unknown.tool",
        arguments: {},
      },
      api,
    );

    expect(response.success).toBe(false);
    expect(response.contentItems[0]).toMatchObject({
      type: "inputText",
      text: expect.stringContaining("Unknown dynamic tool"),
    });
  });

  it("supports desktop.echo", async () => {
    const { api } = createApi();
    const response = await executeDynamicToolCall(
      {
        threadId: "thread-1",
        turnId: "turn-1",
        callId: "call-1",
        tool: "desktop.echo",
        arguments: { value: "hello" },
      },
      api,
    );

    expect(response.success).toBe(true);
    expect(response.contentItems[0]).toMatchObject({
      type: "inputText",
      text: expect.stringContaining("\"value\": \"hello\""),
    });
  });

  it("validates desktop.execCommand arguments", async () => {
    const { api } = createApi();
    const response = await executeDynamicToolCall(
      {
        threadId: "thread-1",
        turnId: "turn-1",
        callId: "call-1",
        tool: "desktop.execCommand",
        arguments: {},
      },
      api,
    );

    expect(response.success).toBe(false);
    expect(response.contentItems[0]).toMatchObject({
      type: "inputText",
      text: expect.stringContaining('requires "command: string[]"'),
    });
  });

  it("runs desktop.execCommand and maps exitCode to success", async () => {
    const { api, execCommandMock } = createApi();
    execCommandMock.mockResolvedValueOnce({
      exitCode: 1,
      stdout: "partial",
      stderr: "boom",
    });

    const response = await executeDynamicToolCall(
      {
        threadId: "thread-1",
        turnId: "turn-1",
        callId: "call-1",
        tool: "desktop.execCommand",
        arguments: {
          command: ["git", "status"],
          cwd: "D:/github/codex",
        },
      },
      api,
    );

    expect(execCommandMock).toHaveBeenCalledWith({
      command: ["git", "status"],
      cwd: "D:/github/codex",
    });
    expect(response.success).toBe(false);
    expect(response.contentItems[0]).toMatchObject({
      type: "inputText",
      text: expect.stringContaining("exitCode: 1"),
    });
  });

  it("runs desktop.openExternal", async () => {
    const { api, openExternalMock } = createApi();
    const response = await executeDynamicToolCall(
      {
        threadId: "thread-1",
        turnId: "turn-1",
        callId: "call-1",
        tool: "desktop.openExternal",
        arguments: {
          url: "https://example.com",
        },
      },
      api,
    );

    expect(openExternalMock).toHaveBeenCalledWith("https://example.com");
    expect(response.success).toBe(true);
    expect(response.contentItems[0]).toMatchObject({
      type: "inputText",
      text: expect.stringContaining("Opened external URL"),
    });
  });
});
