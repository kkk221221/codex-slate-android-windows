import type { BrowserHostControlMode } from "./browserHost";

export type BrowserSessionPlatform = "desktop-cdp" | "android-webview";

export interface BrowserSessionCapabilities {
  tabs: boolean;
  navigation: boolean;
  domInspection: boolean;
  elementInteraction: boolean;
  keyboardInput: boolean;
  screenshots: boolean;
  htmlSnapshots: boolean;
}

export interface BrowserSessionTabSummary {
  id: string;
  title: string;
  url: string;
  loading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  faviconUrl: string | null;
}

export interface BrowserSessionState {
  platform: BrowserSessionPlatform;
  visible: boolean;
  controlMode: BrowserHostControlMode;
  activeTabId: string | null;
  activeUrl: string | null;
  activeTitle: string | null;
  tabs: BrowserSessionTabSummary[];
  capabilities: BrowserSessionCapabilities;
}

export interface BrowserSessionInteractiveElement {
  selector: string;
  role: string | null;
  tagName: string;
  text: string;
  type: string | null;
  href: string | null;
  disabled: boolean;
}

export interface BrowserSessionSnapshot {
  url: string;
  title: string;
  readyState: string;
  textExcerpt: string;
  htmlExcerpt: string | null;
  screenshotDataUrl: string | null;
}

export interface BrowserSessionWaitResult {
  matched: boolean;
  selector?: string | null;
  text?: string | null;
}

export interface BrowserSessionActionResult {
  ok: boolean;
  url: string;
  title: string;
}

export type BrowserSessionCommand =
  | { type: "getState" }
  | { type: "createTab"; url?: string | null; activate?: boolean }
  | { type: "activateTab"; tabId: string }
  | { type: "closeTab"; tabId: string }
  | { type: "navigate"; url: string }
  | { type: "goBack" }
  | { type: "goForward" }
  | { type: "reload" }
  | { type: "setControlMode"; mode: BrowserHostControlMode }
  | { type: "snapshot"; includeHtml?: boolean; includeScreenshot?: boolean }
  | { type: "listInteractiveElements"; limit?: number }
  | { type: "click"; selector: string }
  | { type: "type"; selector: string; text: string; clear?: boolean; submit?: boolean }
  | { type: "pressKey"; key: string }
  | { type: "waitFor"; selector?: string; text?: string; timeoutMs?: number }
  | { type: "scroll"; x?: number; y?: number; selector?: string };

export type BrowserSessionCommandResult =
  | BrowserSessionState
  | BrowserSessionSnapshot
  | BrowserSessionInteractiveElement[]
  | BrowserSessionWaitResult
  | BrowserSessionActionResult;
