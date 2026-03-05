import type { IpcMain, IpcMainInvokeEvent, WebContents } from "electron";
import type { AppServerMethod, RequestParams } from "../shared/appserver";

const APPSERVER_REQUEST_METHOD_ALLOWLIST = [
  "thread/start",
  "thread/list",
  "thread/read",
  "thread/resume",
  "thread/fork",
  "thread/archive",
  "thread/unarchive",
  "thread/name/set",
  "thread/compact/start",
  "thread/rollback",
  "turn/start",
  "turn/steer",
  "turn/interrupt",
  "account/login/start",
  "account/login/cancel",
  "account/logout",
  "config/read",
  "configRequirements/read",
  "config/value/write",
  "config/batchWrite",
  "config/mcpServer/reload",
  "model/list",
  "mcpServerStatus/list",
  "mcpServer/oauth/login",
  "fuzzyFileSearch",
  "gitDiffToRemote",
  "experimentalFeature/list",
  "feedback/upload",
  "windowsSandbox/setupStart",
  "account/read",
  "account/rateLimits/read",
  "app/list",
  "command/exec",
  "skills/list",
  "skills/config/write",
  "getAuthStatus",
] as const satisfies ReadonlyArray<AppServerMethod>;

const APP_SERVER_METHOD_SET = new Set<AppServerMethod>(APPSERVER_REQUEST_METHOD_ALLOWLIST);
const APPSERVER_METHODS_WITHOUT_PARAMS = new Set<AppServerMethod>([
  "account/logout",
  "account/rateLimits/read",
  "configRequirements/read",
  "config/mcpServer/reload",
]);

type AllowedAppServerMethod = (typeof APPSERVER_REQUEST_METHOD_ALLOWLIST)[number];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isTrustedRendererNavigation(targetUrl: string, trustedRendererUrl: string): boolean {
  try {
    const target = new URL(targetUrl);
    const trusted = new URL(trustedRendererUrl);
    if (trusted.protocol === "file:") {
      return target.protocol === "file:" && target.pathname === trusted.pathname;
    }
    return target.origin === trusted.origin;
  } catch {
    return false;
  }
}

export function assertTrustedIpcSender(
  event: Pick<IpcMainInvokeEvent, "sender" | "senderFrame">,
  trustedWebContents: WebContents | null,
  channel: string,
) {
  if (!trustedWebContents || trustedWebContents.isDestroyed()) {
    throw new Error(`IPC sender validation failed for "${channel}": trusted renderer is unavailable`);
  }
  if (event.sender.isDestroyed()) {
    throw new Error(`IPC sender validation failed for "${channel}": sender is destroyed`);
  }
  if (event.sender.id !== trustedWebContents.id) {
    throw new Error(`IPC sender validation failed for "${channel}": sender does not match trusted renderer`);
  }
  const senderMainFrame = event.sender.mainFrame;
  if (event.senderFrame && event.senderFrame !== senderMainFrame) {
    throw new Error(`IPC sender validation failed for "${channel}": subframe sender is not allowed`);
  }
}

export function secureHandle<Args extends unknown[], Result>(
  mainIpc: Pick<IpcMain, "handle">,
  channel: string,
  resolveTrustedWebContents: () => WebContents | null,
  handler: (event: IpcMainInvokeEvent, ...args: Args) => Promise<Result> | Result,
) {
  mainIpc.handle(channel, async (event, ...args) => {
    assertTrustedIpcSender(event, resolveTrustedWebContents(), channel);
    return await handler(event, ...(args as Args));
  });
}

export function parseAppServerRequestInvokePayload(
  method: unknown,
  params: unknown,
): {
  method: AllowedAppServerMethod;
  params: RequestParams<AllowedAppServerMethod>;
} {
  if (typeof method !== "string" || !APP_SERVER_METHOD_SET.has(method as AppServerMethod)) {
    throw new Error(`appserver:request method is not allowed: ${String(method)}`);
  }
  const typedMethod = method as AllowedAppServerMethod;
  if (APPSERVER_METHODS_WITHOUT_PARAMS.has(typedMethod)) {
    if (typeof params !== "undefined" && params !== null) {
      throw new Error(`appserver:request params for "${typedMethod}" must be empty`);
    }
    return {
      method: typedMethod,
      params: undefined as RequestParams<AllowedAppServerMethod>,
    };
  }
  if (!isRecord(params)) {
    throw new Error(`appserver:request params for "${typedMethod}" must be an object`);
  }
  return {
    method: typedMethod,
    params: params as RequestParams<AllowedAppServerMethod>,
  };
}
