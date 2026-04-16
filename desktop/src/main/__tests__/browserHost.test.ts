// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import type { BrowserHostBounds } from "../../shared/browserHost";
import { BrowserHostManager, type BrowserHostAdapter, type BrowserHostView, type BrowserHostWebContents } from "../browserHost";

class FakeWebContents implements BrowserHostWebContents {
  private readonly listeners = new Map<string, Array<(...args: unknown[]) => void>>();
  private opener: ((details: { url: string }) => { action: "allow" | "deny" }) | null = null;
  url = "about:blank";
  title = "about:blank";
  destroyed = false;
  goBack = vi.fn();
  goForward = vi.fn();
  reload = vi.fn();
  focus = vi.fn();
  canGoBack = vi.fn(() => false);
  canGoForward = vi.fn(() => false);
  loadURL = vi.fn(async (url: string) => {
    this.url = url;
  });

  getURL() {
    return this.url;
  }

  getTitle() {
    return this.title;
  }

  isDestroyed() {
    return this.destroyed;
  }

  on(event: string, listener: (...args: unknown[]) => void) {
    const next = this.listeners.get(event) ?? [];
    next.push(listener);
    this.listeners.set(event, next);
  }

  setWindowOpenHandler(handler: (details: { url: string }) => { action: "allow" | "deny" }) {
    this.opener = handler;
  }

  destroy() {
    this.destroyed = true;
  }

  emit(event: string, ...args: unknown[]) {
    for (const listener of this.listeners.get(event) ?? []) {
      listener({}, ...args);
    }
  }

  openNewWindow(url: string) {
    return this.opener?.({ url });
  }
}

function makeHarness() {
  const attachView = vi.fn();
  const detachView = vi.fn();
  const openExternal = vi.fn();
  const states: Array<ReturnType<BrowserHostManager["getState"]>> = [];
  const views: BrowserHostView[] = [];
  const adapter: BrowserHostAdapter = {
    createView: () => {
      const webContents = new FakeWebContents();
      const view: BrowserHostView = {
        webContents,
        setBounds: vi.fn(),
      };
      views.push(view);
      return view;
    },
    attachView,
    detachView,
    openExternal,
  };
  const manager = new BrowserHostManager(adapter, (state) => {
    states.push(state);
  });
  return { manager, attachView, detachView, openExternal, states, views };
}

describe("BrowserHostManager", () => {
  it("creates and attaches a real tab when the viewport becomes visible", () => {
    const { manager, attachView, views } = makeHarness();
    const bounds: BrowserHostBounds = { x: 10, y: 20, width: 300, height: 400 };

    manager.setViewport(bounds, true);

    expect(manager.getState().tabs).toHaveLength(1);
    expect(manager.getState().visible).toBe(true);
    expect(attachView).toHaveBeenCalledTimes(1);
    expect(views[0]?.setBounds).toHaveBeenCalledWith(bounds);
    expect((views[0]?.webContents as FakeWebContents).loadURL).toHaveBeenCalledWith("https://example.com/");
  });

  it("navigates with normalized urls and opens the active page externally", () => {
    const { manager, openExternal, views } = makeHarness();

    manager.setViewport({ x: 0, y: 0, width: 200, height: 240 }, true);
    manager.navigate("openai.com");
    const webContents = views[0]?.webContents as FakeWebContents;
    webContents.title = "OpenAI";
    webContents.url = "https://openai.com";
    webContents.emit("did-navigate", "https://openai.com");

    manager.openExternal();

    expect(webContents.loadURL).toHaveBeenLastCalledWith("https://openai.com");
    expect(openExternal).toHaveBeenCalledWith("https://openai.com");
  });

  it("preserves explicit non-http schemes when navigating", () => {
    const { manager, views } = makeHarness();

    manager.setViewport({ x: 0, y: 0, width: 200, height: 240 }, true);
    manager.navigate("data:text/html,<title>Smoke</title><h1>Smoke</h1>");
    const webContents = views[0]?.webContents as FakeWebContents;

    expect(webContents.loadURL).toHaveBeenLastCalledWith("data:text/html,<title>Smoke</title><h1>Smoke</h1>");
  });

  it("normalizes localhost urls to http instead of treating the host as a custom scheme", () => {
    const { manager, views } = makeHarness();

    manager.setViewport({ x: 0, y: 0, width: 200, height: 240 }, true);
    manager.navigate("localhost:3000");
    const webContents = views[0]?.webContents as FakeWebContents;

    expect(webContents.loadURL).toHaveBeenLastCalledWith("http://localhost:3000");
  });

  it("supports multiple tabs and switches the attached active view", () => {
    const { manager, attachView, detachView, views } = makeHarness();

    manager.setViewport({ x: 0, y: 0, width: 240, height: 300 }, true);
    const firstTabId = manager.getState().activeTabId!;
    manager.createTab("https://example.org", true);
    const secondTabId = manager.getState().activeTabId!;
    manager.activateTab(firstTabId);
    manager.closeTab(secondTabId);

    expect(manager.getState().tabs).toHaveLength(1);
    expect(manager.getState().activeTabId).toBe(firstTabId);
    expect(attachView).toHaveBeenCalledTimes(3);
    expect(detachView).toHaveBeenCalledTimes(2);
    expect((views[1]?.webContents as FakeWebContents).destroyed).toBe(true);
  });

  it("creates a new tab when a page requests a popup window", () => {
    const { manager, views } = makeHarness();

    manager.setViewport({ x: 0, y: 0, width: 240, height: 300 }, true);
    const firstView = views[0]?.webContents as FakeWebContents;
    const result = firstView.openNewWindow("https://example.net");

    expect(result).toEqual({ action: "deny" });
    expect(manager.getState().tabs).toHaveLength(2);
    expect(manager.getState().tabs[1]?.url).toBe("https://example.net");
  });

  it("restores a persisted browser session", () => {
    const { manager, attachView, views } = makeHarness();

    manager.restoreSession({
      controlMode: "user",
      activeTabId: "tab-b",
      tabs: [
        { id: "tab-a", url: "https://example.com/" },
        { id: "tab-b", url: "https://openai.com/" },
      ],
    });
    manager.setViewport({ x: 0, y: 0, width: 300, height: 320 }, true);

    expect(manager.getState().controlMode).toBe("user");
    expect(manager.getState().activeTabId).toBe("tab-b");
    expect(manager.getState().tabs).toHaveLength(2);
    expect(attachView).toHaveBeenCalledTimes(1);
    expect((views[0]?.webContents as FakeWebContents).loadURL).toHaveBeenCalledWith("https://example.com/");
    expect((views[1]?.webContents as FakeWebContents).loadURL).toHaveBeenCalledWith("https://openai.com/");
    expect(manager.getPersistedState()).toEqual({
      controlMode: "user",
      activeTabId: "tab-b",
      tabs: [
        { id: "tab-a", url: "https://example.com/" },
        { id: "tab-b", url: "https://openai.com/" },
      ],
    });
  });
});
