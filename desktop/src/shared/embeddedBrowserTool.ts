import type { JsonValue } from "../protocol/serde_json/JsonValue";
import type { DynamicToolSpec } from "../protocol/v2/DynamicToolSpec";
import type { BrowserHostCommand, BrowserHostControlMode } from "./browserHost";
import type { BrowserSessionCommand } from "./browserSession";

export const EMBEDDED_BROWSER_TOOL_NAME = "embedded_browser";
export const EMBEDDED_BROWSER_DISPLAY_NAME = "Embedded Browser";
export const EMBEDDED_BROWSER_CONFIG_KEY_PATH = "desktop.embedded_browser.enabled";

export type EmbeddedBrowserAction =
  | "get_state"
  | "create_tab"
  | "activate_tab"
  | "close_tab"
  | "navigate"
  | "go_back"
  | "go_forward"
  | "reload"
  | "open_external"
  | "set_control_mode"
  | "snapshot"
  | "list_interactive_elements"
  | "click"
  | "type"
  | "press_key"
  | "wait_for"
  | "scroll";

const EMBEDDED_BROWSER_ACTION_LABELS: Record<EmbeddedBrowserAction, string> = {
  get_state: "Get state",
  create_tab: "Create tab",
  activate_tab: "Activate tab",
  close_tab: "Close tab",
  navigate: "Navigate",
  go_back: "Go back",
  go_forward: "Go forward",
  reload: "Reload",
  open_external: "Open external",
  set_control_mode: "Set control mode",
  snapshot: "Snapshot",
  list_interactive_elements: "List interactive elements",
  click: "Click",
  type: "Type",
  press_key: "Press key",
  wait_for: "Wait for",
  scroll: "Scroll",
};

export type EmbeddedBrowserRuntimeCommand =
  | { target: "session"; command: BrowserSessionCommand }
  | { target: "host"; command: Extract<BrowserHostCommand, { type: "openExternal" }> };

export const EMBEDDED_BROWSER_DYNAMIC_TOOL_SPEC: DynamicToolSpec = {
  name: EMBEDDED_BROWSER_TOOL_NAME,
  description:
    "Control the built-in desktop browser, including tabs, navigation, DOM interaction, keyboard input, waiting, scrolling, snapshots, and screenshots.",
  inputSchema: {
    type: "object",
    required: ["action"],
    additionalProperties: false,
    properties: {
      action: {
        type: "string",
        enum: [
          "get_state",
          "create_tab",
          "activate_tab",
          "close_tab",
          "navigate",
          "go_back",
          "go_forward",
          "reload",
          "open_external",
          "set_control_mode",
          "snapshot",
          "list_interactive_elements",
          "click",
          "type",
          "press_key",
          "wait_for",
          "scroll",
        ],
      },
      url: { type: "string" },
      tabId: { type: "string" },
      selector: { type: "string" },
      text: { type: "string" },
      key: { type: "string" },
      mode: { type: "string", enum: ["assistant", "user"] },
      activate: { type: "boolean" },
      clear: { type: "boolean" },
      submit: { type: "boolean" },
      includeHtml: { type: "boolean" },
      includeScreenshot: { type: "boolean" },
      limit: { type: "integer", minimum: 1, maximum: 100 },
      timeoutMs: { type: "integer", minimum: 100 },
      x: { type: "number" },
      y: { type: "number" },
    },
  },
};

function asObject(value: JsonValue): Record<string, JsonValue> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, JsonValue>;
  }
  return {};
}

function asString(value: JsonValue, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`embedded_browser requires a non-empty string argument: ${field}`);
  }
  return value;
}

function asOptionalBoolean(value: JsonValue): boolean | undefined {
  return typeof value === "boolean" ? value : undefined;
}

function asOptionalInteger(value: JsonValue): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? Math.trunc(value) : undefined;
}

function asOptionalNumber(value: JsonValue): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function readBooleanPath(
  root: Record<string, unknown> | null | undefined,
  path: readonly string[],
): boolean | undefined {
  let cursor: unknown = root;
  for (const segment of path) {
    if (!cursor || typeof cursor !== "object" || Array.isArray(cursor)) {
      return undefined;
    }
    cursor = (cursor as Record<string, unknown>)[segment];
  }
  return typeof cursor === "boolean" ? cursor : undefined;
}

function normalizeAction(value: JsonValue): EmbeddedBrowserAction {
  const action = asString(value, "action").trim().toLowerCase();
  switch (action) {
    case "get_state":
    case "create_tab":
    case "activate_tab":
    case "close_tab":
    case "navigate":
    case "go_back":
    case "go_forward":
    case "reload":
    case "open_external":
    case "set_control_mode":
    case "snapshot":
    case "list_interactive_elements":
    case "click":
    case "type":
    case "press_key":
    case "wait_for":
    case "scroll":
      return action;
    case "new_tab":
      return "create_tab";
    case "select_tab":
      return "activate_tab";
    case "list_elements":
      return "list_interactive_elements";
    case "control_mode":
      return "set_control_mode";
    default:
      throw new Error(`Unsupported embedded_browser action: ${action}`);
  }
}

export function readEmbeddedBrowserAction(value: unknown): EmbeddedBrowserAction | null {
  try {
    return normalizeAction(value as JsonValue);
  } catch (_error) {
    return null;
  }
}

export function formatEmbeddedBrowserAction(action: EmbeddedBrowserAction): string {
  return EMBEDDED_BROWSER_ACTION_LABELS[action];
}

function asControlMode(value: JsonValue): BrowserHostControlMode {
  const mode = asString(value, "mode").trim().toLowerCase();
  if (mode === "assistant" || mode === "user") {
    return mode;
  }
  throw new Error(`embedded_browser mode must be "assistant" or "user", received: ${mode}`);
}

export function isEmbeddedBrowserToolEnabled(config: unknown): boolean {
  const record =
    config && typeof config === "object" && !Array.isArray(config)
      ? (config as Record<string, unknown>)
      : null;
  return (
    readBooleanPath(record, ["desktop", "embedded_browser", "enabled"]) ??
    readBooleanPath(record, ["mcp_servers", EMBEDDED_BROWSER_TOOL_NAME, "enabled"]) ??
    false
  );
}

export function embeddedBrowserRuntimeCommandFromArgs(
  argsValue: JsonValue,
): EmbeddedBrowserRuntimeCommand {
  const args = asObject(argsValue);
  const action = normalizeAction(args.action ?? null);
  switch (action) {
    case "get_state":
      return { target: "session", command: { type: "getState" } };
    case "create_tab":
      return {
        target: "session",
        command: {
          type: "createTab",
          url: typeof args.url === "string" ? args.url : null,
          activate: asOptionalBoolean(args.activate),
        },
      };
    case "activate_tab":
      return {
        target: "session",
        command: { type: "activateTab", tabId: asString(args.tabId ?? null, "tabId") },
      };
    case "close_tab":
      return {
        target: "session",
        command: { type: "closeTab", tabId: asString(args.tabId ?? null, "tabId") },
      };
    case "navigate":
      return {
        target: "session",
        command: { type: "navigate", url: asString(args.url ?? null, "url") },
      };
    case "go_back":
      return { target: "session", command: { type: "goBack" } };
    case "go_forward":
      return { target: "session", command: { type: "goForward" } };
    case "reload":
      return { target: "session", command: { type: "reload" } };
    case "open_external":
      return { target: "host", command: { type: "openExternal" } };
    case "set_control_mode":
      return {
        target: "session",
        command: { type: "setControlMode", mode: asControlMode(args.mode ?? null) },
      };
    case "snapshot":
      return {
        target: "session",
        command: {
          type: "snapshot",
          includeHtml: asOptionalBoolean(args.includeHtml),
          includeScreenshot: asOptionalBoolean(args.includeScreenshot),
        },
      };
    case "list_interactive_elements":
      return {
        target: "session",
        command: {
          type: "listInteractiveElements",
          limit: asOptionalInteger(args.limit),
        },
      };
    case "click":
      return {
        target: "session",
        command: { type: "click", selector: asString(args.selector ?? null, "selector") },
      };
    case "type":
      return {
        target: "session",
        command: {
          type: "type",
          selector: asString(args.selector ?? null, "selector"),
          text: typeof args.text === "string" ? args.text : "",
          clear: asOptionalBoolean(args.clear),
          submit: asOptionalBoolean(args.submit),
        },
      };
    case "press_key":
      return {
        target: "session",
        command: { type: "pressKey", key: asString(args.key ?? null, "key") },
      };
    case "wait_for":
      return {
        target: "session",
        command: {
          type: "waitFor",
          selector: typeof args.selector === "string" ? args.selector : undefined,
          text: typeof args.text === "string" ? args.text : undefined,
          timeoutMs: asOptionalInteger(args.timeoutMs),
        },
      };
    case "scroll":
      return {
        target: "session",
        command: {
          type: "scroll",
          selector: typeof args.selector === "string" ? args.selector : undefined,
          x: asOptionalNumber(args.x),
          y: asOptionalNumber(args.y),
        },
      };
  }
}
