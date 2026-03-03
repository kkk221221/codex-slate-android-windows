import type { CodexDesktopApi } from "../../shared/appserver";

declare global {
  interface Window {
    codex: CodexDesktopApi;
  }
}

export {};
