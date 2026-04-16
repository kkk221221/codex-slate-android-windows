// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  EMBEDDED_BROWSER_DYNAMIC_TOOL_SPEC,
  embeddedBrowserRuntimeCommandFromArgs,
  isEmbeddedBrowserToolEnabled,
} from "../../shared/embeddedBrowserTool";

describe("embeddedBrowserTool", () => {
  it("exposes a single comprehensive dynamic tool spec", () => {
    expect(EMBEDDED_BROWSER_DYNAMIC_TOOL_SPEC.name).toBe("embedded_browser");
    expect(EMBEDDED_BROWSER_DYNAMIC_TOOL_SPEC.inputSchema).toEqual(
      expect.objectContaining({
        type: "object",
        required: ["action"],
      }),
    );
  });

  it("detects enablement from desktop config and MCP fallback config", () => {
    expect(isEmbeddedBrowserToolEnabled(null)).toBe(false);
    expect(
      isEmbeddedBrowserToolEnabled({
        desktop: {
          embedded_browser: {
            enabled: true,
          },
        },
      }),
    ).toBe(true);
    expect(
      isEmbeddedBrowserToolEnabled({
        mcp_servers: {
          embedded_browser: {
            enabled: true,
          },
        },
      }),
    ).toBe(true);
    expect(
      isEmbeddedBrowserToolEnabled({
        desktop: {
          embedded_browser: {
            enabled: false,
          },
        },
      }),
    ).toBe(false);
  });

  it("maps every supported action into the expected runtime command", () => {
    const cases = [
      [{ action: "get_state" }, { target: "session", command: { type: "getState" } }],
      [
        { action: "create_tab", url: "https://example.com", activate: false },
        {
          target: "session",
          command: { type: "createTab", url: "https://example.com", activate: false },
        },
      ],
      [
        { action: "activate_tab", tabId: "tab-1" },
        { target: "session", command: { type: "activateTab", tabId: "tab-1" } },
      ],
      [
        { action: "close_tab", tabId: "tab-2" },
        { target: "session", command: { type: "closeTab", tabId: "tab-2" } },
      ],
      [
        { action: "navigate", url: "https://openai.com" },
        { target: "session", command: { type: "navigate", url: "https://openai.com" } },
      ],
      [{ action: "go_back" }, { target: "session", command: { type: "goBack" } }],
      [{ action: "go_forward" }, { target: "session", command: { type: "goForward" } }],
      [{ action: "reload" }, { target: "session", command: { type: "reload" } }],
      [{ action: "open_external" }, { target: "host", command: { type: "openExternal" } }],
      [
        { action: "set_control_mode", mode: "user" },
        { target: "session", command: { type: "setControlMode", mode: "user" } },
      ],
      [
        { action: "snapshot", includeHtml: true, includeScreenshot: true },
        {
          target: "session",
          command: { type: "snapshot", includeHtml: true, includeScreenshot: true },
        },
      ],
      [
        { action: "list_interactive_elements", limit: 12 },
        { target: "session", command: { type: "listInteractiveElements", limit: 12 } },
      ],
      [
        { action: "click", selector: "#submit" },
        { target: "session", command: { type: "click", selector: "#submit" } },
      ],
      [
        { action: "type", selector: "input[name=q]", text: "codex", clear: false, submit: true },
        {
          target: "session",
          command: {
            type: "type",
            selector: "input[name=q]",
            text: "codex",
            clear: false,
            submit: true,
          },
        },
      ],
      [
        { action: "press_key", key: "Enter" },
        { target: "session", command: { type: "pressKey", key: "Enter" } },
      ],
      [
        { action: "wait_for", selector: "#done", text: "Ready", timeoutMs: 2500 },
        {
          target: "session",
          command: { type: "waitFor", selector: "#done", text: "Ready", timeoutMs: 2500 },
        },
      ],
      [
        { action: "scroll", selector: "#pane", x: 12, y: 34 },
        { target: "session", command: { type: "scroll", selector: "#pane", x: 12, y: 34 } },
      ],
    ] as const;

    for (const [args, expected] of cases) {
      expect(embeddedBrowserRuntimeCommandFromArgs(args)).toEqual(expected);
    }
  });

  it("supports backward-compatible action aliases", () => {
    expect(embeddedBrowserRuntimeCommandFromArgs({ action: "new_tab" })).toEqual({
      target: "session",
      command: { type: "createTab", url: null, activate: undefined },
    });
    expect(embeddedBrowserRuntimeCommandFromArgs({ action: "select_tab", tabId: "tab-1" })).toEqual({
      target: "session",
      command: { type: "activateTab", tabId: "tab-1" },
    });
    expect(embeddedBrowserRuntimeCommandFromArgs({ action: "list_elements" })).toEqual({
      target: "session",
      command: { type: "listInteractiveElements", limit: undefined },
    });
    expect(embeddedBrowserRuntimeCommandFromArgs({ action: "control_mode", mode: "assistant" })).toEqual({
      target: "session",
      command: { type: "setControlMode", mode: "assistant" },
    });
  });

  it("rejects invalid actions and invalid required arguments", () => {
    expect(() => embeddedBrowserRuntimeCommandFromArgs({ action: "hover" })).toThrow(
      /Unsupported embedded_browser action/,
    );
    expect(() => embeddedBrowserRuntimeCommandFromArgs({ action: "navigate" })).toThrow(
      /non-empty string argument: url/,
    );
    expect(() => embeddedBrowserRuntimeCommandFromArgs({ action: "set_control_mode", mode: "agent" })).toThrow(
      /mode must be "assistant" or "user"/,
    );
    expect(() => embeddedBrowserRuntimeCommandFromArgs({ action: "click", selector: "" })).toThrow(
      /non-empty string argument: selector/,
    );
  });
});
