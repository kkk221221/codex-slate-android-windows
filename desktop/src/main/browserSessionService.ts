import type { BrowserHostManager } from "./browserHost";
import { DesktopCdpBrowserSessionDriver } from "./browserSessionDriver";
import type {
  BrowserSessionCapabilities,
  BrowserSessionCommand,
  BrowserSessionCommandResult,
  BrowserSessionState,
} from "../shared/browserSession";

const DESKTOP_BROWSER_SESSION_CAPABILITIES: BrowserSessionCapabilities = {
  tabs: true,
  navigation: true,
  domInspection: true,
  elementInteraction: true,
  keyboardInput: true,
  screenshots: true,
  htmlSnapshots: true,
};

export class DesktopBrowserSessionService {
  private readonly browserHostManager: BrowserHostManager;
  private readonly driver: DesktopCdpBrowserSessionDriver;

  constructor(browserHostManager: BrowserHostManager) {
    this.browserHostManager = browserHostManager;
    this.driver = new DesktopCdpBrowserSessionDriver(() => this.browserHostManager.getActiveWebContents());
  }

  async run(command: BrowserSessionCommand): Promise<BrowserSessionCommandResult> {
    switch (command.type) {
      case "getState":
        return this.buildState();
      case "createTab":
        this.browserHostManager.createTab(command.url, command.activate !== false);
        return this.buildState();
      case "activateTab":
        this.browserHostManager.activateTab(command.tabId);
        return this.buildState();
      case "closeTab":
        this.browserHostManager.closeTab(command.tabId);
        return this.buildState();
      case "navigate":
        this.browserHostManager.navigate(command.url);
        return this.buildState();
      case "goBack":
        this.browserHostManager.goBack();
        return this.buildState();
      case "goForward":
        this.browserHostManager.goForward();
        return this.buildState();
      case "reload":
        this.browserHostManager.reload();
        return this.buildState();
      case "setControlMode":
        this.browserHostManager.setControlMode(command.mode);
        return this.buildState();
      default:
        return await this.driver.run(command);
    }
  }

  private buildState(): BrowserSessionState {
    const state = this.browserHostManager.getState();
    const activeTab = state.tabs.find((tab) => tab.id === state.activeTabId) ?? null;
    return {
      platform: "desktop-cdp",
      visible: state.visible,
      controlMode: state.controlMode,
      activeTabId: state.activeTabId,
      activeUrl: activeTab?.url ?? null,
      activeTitle: activeTab?.title ?? null,
      tabs: state.tabs.map((tab) => ({ ...tab })),
      capabilities: DESKTOP_BROWSER_SESSION_CAPABILITIES,
    };
  }
}
