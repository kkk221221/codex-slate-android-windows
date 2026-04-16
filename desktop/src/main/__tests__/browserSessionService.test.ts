// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import type { BrowserHostManager, BrowserHostWebContents } from "../browserHost";
import { DesktopBrowserSessionService } from "../browserSessionService";

function makeManager() {
  const state = {
    visible: true,
    controlMode: "assistant" as const,
    activeTabId: "tab-1",
    tabs: [
      {
        id: "tab-1",
        title: "Example",
        url: "https://example.com/",
        loading: false,
        canGoBack: true,
        canGoForward: false,
        faviconUrl: null,
      },
    ],
  };
  const webContents = {
    isDestroyed: () => false,
  } as BrowserHostWebContents;
  return {
    state,
    webContents,
    manager: {
      getState: vi.fn(() => state),
      getActiveWebContents: vi.fn(() => webContents),
      createTab: vi.fn(),
      activateTab: vi.fn(),
      closeTab: vi.fn(),
      navigate: vi.fn(),
      goBack: vi.fn(),
      goForward: vi.fn(),
      reload: vi.fn(),
      setControlMode: vi.fn(),
    } as unknown as BrowserHostManager,
  };
}

describe("DesktopBrowserSessionService", () => {
  it("builds browser state from the host manager", async () => {
    const { manager } = makeManager();
    const service = new DesktopBrowserSessionService(manager);

    await expect(service.run({ type: "getState" })).resolves.toEqual({
      platform: "desktop-cdp",
      visible: true,
      controlMode: "assistant",
      activeTabId: "tab-1",
      activeUrl: "https://example.com/",
      activeTitle: "Example",
      tabs: [
        {
          id: "tab-1",
          title: "Example",
          url: "https://example.com/",
          loading: false,
          canGoBack: true,
          canGoForward: false,
          faviconUrl: null,
        },
      ],
      capabilities: {
        tabs: true,
        navigation: true,
        domInspection: true,
        elementInteraction: true,
        keyboardInput: true,
        screenshots: true,
        htmlSnapshots: true,
      },
    });
  });

  it("dispatches every host-managed command and returns refreshed state", async () => {
    const harness = makeManager();
    const service = new DesktopBrowserSessionService(harness.manager);
    const cases = [
      [{ type: "createTab", url: "https://openai.com", activate: false }, "createTab", ["https://openai.com", false]],
      [{ type: "activateTab", tabId: "tab-2" }, "activateTab", ["tab-2"]],
      [{ type: "closeTab", tabId: "tab-3" }, "closeTab", ["tab-3"]],
      [{ type: "navigate", url: "https://example.org" }, "navigate", ["https://example.org"]],
      [{ type: "goBack" }, "goBack", []],
      [{ type: "goForward" }, "goForward", []],
      [{ type: "reload" }, "reload", []],
      [{ type: "setControlMode", mode: "user" }, "setControlMode", ["user"]],
    ] as const;

    for (const [command, method, args] of cases) {
      await service.run(command);
      const fn = (harness.manager as unknown as Record<string, ReturnType<typeof vi.fn>>)[method];
      expect(fn).toHaveBeenCalledWith(...args);
    }
  });

  it("delegates DOM-oriented commands to the CDP driver", async () => {
    const { manager } = makeManager();
    const service = new DesktopBrowserSessionService(manager);
    const driverRun = vi.fn(async () => ({
      matched: true,
      selector: "#done",
      text: null,
    }));
    (service as unknown as { driver: { run: typeof driverRun } }).driver = { run: driverRun };

    await expect(service.run({ type: "waitFor", selector: "#done" })).resolves.toEqual({
      matched: true,
      selector: "#done",
      text: null,
    });
    expect(driverRun).toHaveBeenCalledWith({ type: "waitFor", selector: "#done" });
  });
});
