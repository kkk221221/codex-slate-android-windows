import type { CodexDesktopApi } from "./appserver";
import type { BrowserHostCommand, BrowserHostState } from "./browserHost";
import type { BrowserSessionCommand, BrowserSessionCommandResult } from "./browserSession";
import type { BrowserSessionToolDefinition } from "./browserSessionTools";
import type { DesktopWindowState } from "./windowControls";

export interface ElectronBridgeApi {
  windowType: "electron";
  sendMessageFromView: (payload: unknown) => Promise<void>;
  getPathForFile: (file: unknown) => string | null;
  sendWorkerMessageFromView: (workerId: string, payload: unknown) => Promise<void>;
  subscribeToWorkerMessages: (
    workerId: string,
    listener: (payload: unknown) => void,
  ) => () => void;
  showContextMenu: (payload: unknown) => Promise<void>;
  triggerSentryTestError: () => Promise<void>;
  getSentryInitOptions: () => unknown;
  getAppSessionId: () => unknown;
  getBuildFlavor: () => unknown;
  minimizeWindow: () => Promise<void>;
  toggleMaximizeWindow: () => Promise<DesktopWindowState>;
  closeWindow: () => Promise<void>;
  getWindowState: () => Promise<DesktopWindowState>;
  onWindowStateChange: (listener: (state: DesktopWindowState) => void) => () => void;
  invokeBrowserHost: (command: BrowserHostCommand) => Promise<BrowserHostState>;
  invokeBrowserSession: (command: BrowserSessionCommand) => Promise<BrowserSessionCommandResult>;
  getBrowserSessionToolSpecs: () => Promise<BrowserSessionToolDefinition[]>;
  invokeBrowserSessionTool: (tool: string, args?: unknown) => Promise<unknown>;
  onBrowserHostStateChange: (listener: (state: BrowserHostState) => void) => () => void;
}

declare global {
  interface Window {
    codex: CodexDesktopApi;
    electronBridge: ElectronBridgeApi;
    codexWindowType: "electron";
  }
}

export {};
