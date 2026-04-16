import type { CallToolResult } from "../protocol/CallToolResult";
import type { JsonValue } from "../protocol/serde_json/JsonValue";
import type { DynamicToolSpec } from "../protocol/v2/DynamicToolSpec";
import type { BrowserSessionCommand, BrowserSessionCommandResult } from "./browserSession";

export type BrowserSessionToolName =
  | "browser_get_state"
  | "browser_navigate"
  | "browser_new_tab"
  | "browser_close_tab"
  | "browser_select_tab"
  | "browser_go_back"
  | "browser_go_forward"
  | "browser_reload"
  | "browser_snapshot"
  | "browser_list_interactive_elements"
  | "browser_click"
  | "browser_type"
  | "browser_press_key"
  | "browser_wait_for"
  | "browser_scroll";

export interface BrowserSessionToolInvocation {
  tool: BrowserSessionToolName;
  arguments: JsonValue;
}

export type BrowserSessionToolRunner = (
  command: BrowserSessionCommand,
) => Promise<BrowserSessionCommandResult>;

export interface BrowserSessionToolDefinition {
  name: BrowserSessionToolName;
  description: string;
  inputSchema: DynamicToolSpec["inputSchema"];
}

function textResult(text: string, structuredContent?: JsonValue): CallToolResult {
  return {
    content: [{ type: "input_text", text }],
    structuredContent,
  };
}

export const BROWSER_SESSION_TOOL_DEFINITIONS: BrowserSessionToolDefinition[] = [
  {
    name: "browser_get_state",
    description: "Read the current browser session state, including active tab, URL, title, and capabilities.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {},
    },
  },
  {
    name: "browser_navigate",
    description: "Navigate the active browser tab to a URL.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["url"],
      properties: {
        url: { type: "string", minLength: 1 },
      },
    },
  },
  {
    name: "browser_new_tab",
    description: "Create a new browser tab and optionally activate it.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        url: { type: "string" },
        activate: { type: "boolean" },
      },
    },
  },
  {
    name: "browser_close_tab",
    description: "Close a browser tab by id.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["tabId"],
      properties: {
        tabId: { type: "string", minLength: 1 },
      },
    },
  },
  {
    name: "browser_select_tab",
    description: "Activate a browser tab by id.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["tabId"],
      properties: {
        tabId: { type: "string", minLength: 1 },
      },
    },
  },
  {
    name: "browser_go_back",
    description: "Navigate the active browser tab backward in its history.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {},
    },
  },
  {
    name: "browser_go_forward",
    description: "Navigate the active browser tab forward in its history.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {},
    },
  },
  {
    name: "browser_reload",
    description: "Reload the active browser tab.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {},
    },
  },
  {
    name: "browser_snapshot",
    description: "Capture a browser snapshot with page text, optional HTML, and optional screenshot data URL.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        includeHtml: { type: "boolean" },
        includeScreenshot: { type: "boolean" },
      },
    },
  },
  {
    name: "browser_list_interactive_elements",
    description: "List interactive elements from the active page with selectors suitable for follow-up actions.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        limit: { type: "integer", minimum: 1, maximum: 100 },
      },
    },
  },
  {
    name: "browser_click",
    description: "Click an element in the active page using a CSS selector.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["selector"],
      properties: {
        selector: { type: "string", minLength: 1 },
      },
    },
  },
  {
    name: "browser_type",
    description: "Type text into an element selected by CSS selector, optionally clearing it first and submitting.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["selector", "text"],
      properties: {
        selector: { type: "string", minLength: 1 },
        text: { type: "string" },
        clear: { type: "boolean" },
        submit: { type: "boolean" },
      },
    },
  },
  {
    name: "browser_press_key",
    description: "Send a keyboard key to the active browser page.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["key"],
      properties: {
        key: { type: "string", minLength: 1 },
      },
    },
  },
  {
    name: "browser_wait_for",
    description: "Wait until a selector or text appears in the active page.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        selector: { type: "string" },
        text: { type: "string" },
        timeoutMs: { type: "integer", minimum: 100 },
      },
    },
  },
  {
    name: "browser_scroll",
    description: "Scroll the page or scroll an element into view using a selector.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        selector: { type: "string" },
        x: { type: "number" },
        y: { type: "number" },
      },
    },
  },
];

export function getBrowserSessionDynamicToolSpecs(): DynamicToolSpec[] {
  return BROWSER_SESSION_TOOL_DEFINITIONS.map(({ name, description, inputSchema }) => ({
    name,
    description,
    inputSchema,
  }));
}

function asObject(value: JsonValue): Record<string, JsonValue> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, JsonValue>;
  }
  return {};
}

function asString(value: JsonValue, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`Expected a non-empty string for "${field}"`);
  }
  return value;
}

function asOptionalBoolean(value: JsonValue): boolean | undefined {
  return typeof value === "boolean" ? value : undefined;
}

function asOptionalFiniteNumber(value: JsonValue): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function asOptionalInteger(value: JsonValue): number | undefined {
  const numeric = asOptionalFiniteNumber(value);
  return numeric === undefined ? undefined : Math.trunc(numeric);
}

export function browserSessionCommandFromToolInvocation(
  invocation: BrowserSessionToolInvocation,
): BrowserSessionCommand {
  const args = asObject(invocation.arguments);
  switch (invocation.tool) {
    case "browser_get_state":
      return { type: "getState" };
    case "browser_navigate":
      return { type: "navigate", url: asString(args.url ?? null, "url") };
    case "browser_new_tab":
      return {
        type: "createTab",
        url: typeof args.url === "string" ? args.url : null,
        activate: asOptionalBoolean(args.activate),
      };
    case "browser_close_tab":
      return { type: "closeTab", tabId: asString(args.tabId ?? null, "tabId") };
    case "browser_select_tab":
      return { type: "activateTab", tabId: asString(args.tabId ?? null, "tabId") };
    case "browser_go_back":
      return { type: "goBack" };
    case "browser_go_forward":
      return { type: "goForward" };
    case "browser_reload":
      return { type: "reload" };
    case "browser_snapshot":
      return {
        type: "snapshot",
        includeHtml: asOptionalBoolean(args.includeHtml),
        includeScreenshot: asOptionalBoolean(args.includeScreenshot),
      };
    case "browser_list_interactive_elements":
      return {
        type: "listInteractiveElements",
        limit: asOptionalInteger(args.limit),
      };
    case "browser_click":
      return { type: "click", selector: asString(args.selector ?? null, "selector") };
    case "browser_type":
      return {
        type: "type",
        selector: asString(args.selector ?? null, "selector"),
        text: typeof args.text === "string" ? args.text : "",
        clear: asOptionalBoolean(args.clear),
        submit: asOptionalBoolean(args.submit),
      };
    case "browser_press_key":
      return { type: "pressKey", key: asString(args.key ?? null, "key") };
    case "browser_wait_for":
      return {
        type: "waitFor",
        selector: typeof args.selector === "string" ? args.selector : undefined,
        text: typeof args.text === "string" ? args.text : undefined,
        timeoutMs: asOptionalInteger(args.timeoutMs),
      };
    case "browser_scroll":
      return {
        type: "scroll",
        selector: typeof args.selector === "string" ? args.selector : undefined,
        x: asOptionalFiniteNumber(args.x),
        y: asOptionalFiniteNumber(args.y),
      };
  }
  const unreachable: never = invocation.tool;
  throw new Error(`Unsupported browser session tool: ${String(unreachable)}`);
}

export async function invokeBrowserSessionTool(
  invocation: BrowserSessionToolInvocation,
  runCommand: BrowserSessionToolRunner,
): Promise<CallToolResult> {
  const result = await runCommand(browserSessionCommandFromToolInvocation(invocation));
  return textResult(JSON.stringify(result, null, 2), result as JsonValue);
}
