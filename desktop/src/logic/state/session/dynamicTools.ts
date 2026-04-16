import type { DynamicToolSpec } from "../../../protocol/v2/DynamicToolSpec";
import {
  EMBEDDED_BROWSER_DYNAMIC_TOOL_SPEC,
  isEmbeddedBrowserToolEnabled,
} from "../../../shared/embeddedBrowserTool";

export const DEFAULT_DYNAMIC_TOOLS: DynamicToolSpec[] = [
  {
    name: "desktop.execCommand",
    description: "Execute a shell command in the local desktop environment.",
    inputSchema: {
      type: "object",
      properties: {
        command: { type: "string" },
        cwd: { type: "string" },
        timeoutMs: { type: "integer", minimum: 1 },
      },
      required: ["command"],
      additionalProperties: false,
    },
  },
  {
    name: "desktop.openExternal",
    description: "Open an external URL using the system browser.",
    inputSchema: {
      type: "object",
      properties: {
        url: { type: "string" },
      },
      required: ["url"],
      additionalProperties: false,
    },
  },
  {
    name: "desktop.echo",
    description: "Echo content to verify dynamic tool round-trip behavior.",
    inputSchema: {
      type: "object",
      properties: {
        text: { type: "string" },
      },
      required: ["text"],
      additionalProperties: false,
    },
  },
];

export function getDynamicToolsForConfig(config: unknown): DynamicToolSpec[] {
  if (!isEmbeddedBrowserToolEnabled(config)) {
    return DEFAULT_DYNAMIC_TOOLS;
  }
  return [...DEFAULT_DYNAMIC_TOOLS, EMBEDDED_BROWSER_DYNAMIC_TOOL_SPEC];
}
