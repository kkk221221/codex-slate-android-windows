import type { CodexDesktopApi } from "./appserver";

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
}

declare global {
  interface Window {
    codex: CodexDesktopApi;
    electronBridge: ElectronBridgeApi;
    codexWindowType: "electron";
  }
}

export {};
