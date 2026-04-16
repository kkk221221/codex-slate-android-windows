export interface BrowserHostBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type BrowserHostControlMode = "assistant" | "user";

export interface BrowserHostTabState {
  id: string;
  title: string;
  url: string;
  loading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  faviconUrl: string | null;
}

export interface BrowserHostState {
  visible: boolean;
  controlMode: BrowserHostControlMode;
  activeTabId: string | null;
  tabs: BrowserHostTabState[];
}

export type BrowserHostCommand =
  | { type: "getState" }
  | { type: "setViewport"; bounds: BrowserHostBounds | null; visible: boolean }
  | { type: "createTab"; url?: string | null; activate?: boolean }
  | { type: "activateTab"; tabId: string }
  | { type: "closeTab"; tabId: string }
  | { type: "navigate"; url: string }
  | { type: "goBack" }
  | { type: "goForward" }
  | { type: "reload" }
  | { type: "openExternal" }
  | { type: "setControlMode"; mode: BrowserHostControlMode };
