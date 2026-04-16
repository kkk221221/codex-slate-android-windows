// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { DesktopCdpBrowserSessionDriver } from "../browserSessionDriver";
import type { BrowserHostWebContents } from "../browserHost";

class FakeDebuggerBridge {
  readonly commands: Array<{ method: string; params?: Record<string, unknown> }> = [];
  readonly queuedEvaluations: unknown[] = [];
  attached = false;

  isAttached() {
    return this.attached;
  }

  attach = vi.fn((version: string) => {
    this.attached = true;
    expect(version).toBe("1.3");
  });

  detach = vi.fn(() => {
    this.attached = false;
  });

  sendCommand = vi.fn(async (method: string, params?: Record<string, unknown>) => {
    this.commands.push({ method, params });
    if (method === "Runtime.evaluate") {
      return { result: { value: this.queuedEvaluations.shift() } };
    }
    if (method === "Page.captureScreenshot") {
      return { data: "ZmFrZS1wbmc=" };
    }
    return {};
  });
}

function makeWebContents(debuggerBridge: FakeDebuggerBridge): BrowserHostWebContents {
  return {
    loadURL: async () => undefined,
    getURL: () => "https://example.com/",
    getTitle: () => "Example",
    canGoBack: () => false,
    canGoForward: () => false,
    goBack: () => undefined,
    goForward: () => undefined,
    reload: () => undefined,
    focus: () => undefined,
    isDestroyed: () => false,
    on: () => undefined,
    setWindowOpenHandler: () => undefined,
    debugger: debuggerBridge,
  };
}

describe("DesktopCdpBrowserSessionDriver", () => {
  it("captures snapshots with optional screenshot data", async () => {
    const bridge = new FakeDebuggerBridge();
    bridge.queuedEvaluations.push({
      url: "https://example.com/",
      title: "Example",
      readyState: "complete",
      textExcerpt: "Hello world",
      htmlExcerpt: "<html><body>Hello world</body></html>",
    });

    const driver = new DesktopCdpBrowserSessionDriver(() => makeWebContents(bridge));
    const result = await driver.run({ type: "snapshot", includeHtml: true, includeScreenshot: true });

    expect(result).toEqual({
      url: "https://example.com/",
      title: "Example",
      readyState: "complete",
      textExcerpt: "Hello world",
      htmlExcerpt: "<html><body>Hello world</body></html>",
      screenshotDataUrl: "data:image/png;base64,ZmFrZS1wbmc=",
    });
    expect(bridge.attach).toHaveBeenCalledTimes(1);
    expect(bridge.sendCommand).toHaveBeenCalledWith(
      "Page.captureScreenshot",
      expect.objectContaining({ format: "png" }),
    );
  });

  it("lists interactive elements from the active page", async () => {
    const bridge = new FakeDebuggerBridge();
    bridge.queuedEvaluations.push([
      {
        selector: "#submit",
        role: "button",
        tagName: "button",
        text: "Submit order now",
        type: null,
        href: null,
        disabled: false,
      },
    ]);

    const driver = new DesktopCdpBrowserSessionDriver(() => makeWebContents(bridge));
    const result = await driver.run({ type: "listInteractiveElements", limit: 10 });

    expect(result).toEqual([
      {
        selector: "#submit",
        role: "button",
        tagName: "button",
        text: "Submit order now",
        type: null,
        href: null,
        disabled: false,
      },
    ]);
  });

  it("types into a selector and reports the current page", async () => {
    const bridge = new FakeDebuggerBridge();
    bridge.queuedEvaluations.push(true, {
      url: "https://example.com/login",
      title: "Login",
    });

    const driver = new DesktopCdpBrowserSessionDriver(() => makeWebContents(bridge));
    const result = await driver.run({
      type: "type",
      selector: "input[name=email]",
      text: "user@example.com",
      clear: true,
      submit: false,
    });

    expect(result).toEqual({
      ok: true,
      url: "https://example.com/login",
      title: "Login",
    });
  });

  it("waits until a selector appears", async () => {
    const bridge = new FakeDebuggerBridge();
    bridge.queuedEvaluations.push(false, false, true);

    const driver = new DesktopCdpBrowserSessionDriver(() => makeWebContents(bridge));
    const result = await driver.run({ type: "waitFor", selector: "#done", timeoutMs: 800 });

    expect(result).toEqual({
      matched: true,
      selector: "#done",
      text: null,
    });
  });

  it("dispatches keyboard input through CDP", async () => {
    const bridge = new FakeDebuggerBridge();
    bridge.queuedEvaluations.push({
      url: "https://example.com/",
      title: "Example",
    });
    const driver = new DesktopCdpBrowserSessionDriver(() => makeWebContents(bridge));

    const result = await driver.run({ type: "pressKey", key: "Enter" });

    expect(result).toEqual({
      ok: true,
      url: "https://example.com/",
      title: "Example",
    });
    expect(bridge.sendCommand).toHaveBeenCalledWith(
      "Input.dispatchKeyEvent",
      expect.objectContaining({ type: "keyDown", key: "Enter" }),
    );
    expect(bridge.sendCommand).toHaveBeenCalledWith(
      "Input.dispatchKeyEvent",
      expect.objectContaining({ type: "keyUp", key: "Enter" }),
    );
  });

  it("clicks a selector and returns the resulting page metadata", async () => {
    const bridge = new FakeDebuggerBridge();
    bridge.queuedEvaluations.push(true, {
      url: "https://example.com/checkout",
      title: "Checkout",
    });

    const driver = new DesktopCdpBrowserSessionDriver(() => makeWebContents(bridge));
    const result = await driver.run({ type: "click", selector: "#checkout" });

    expect(result).toEqual({
      ok: true,
      url: "https://example.com/checkout",
      title: "Checkout",
    });
  });

  it("scrolls the page by coordinates when no selector is provided", async () => {
    const bridge = new FakeDebuggerBridge();
    bridge.queuedEvaluations.push(true, {
      url: "https://example.com/docs",
      title: "Docs",
    });

    const driver = new DesktopCdpBrowserSessionDriver(() => makeWebContents(bridge));
    const result = await driver.run({ type: "scroll", x: 0, y: 480 });

    expect(result).toEqual({
      ok: true,
      url: "https://example.com/docs",
      title: "Docs",
    });
  });

  it("scrolls a selector into view when a selector is provided", async () => {
    const bridge = new FakeDebuggerBridge();
    bridge.queuedEvaluations.push(true, {
      url: "https://example.com/pricing",
      title: "Pricing",
    });

    const driver = new DesktopCdpBrowserSessionDriver(() => makeWebContents(bridge));
    const result = await driver.run({ type: "scroll", selector: "#pricing" });

    expect(result).toEqual({
      ok: true,
      url: "https://example.com/pricing",
      title: "Pricing",
    });
  });

  it("returns an unmatched wait result when the selector or text never appears", async () => {
    const bridge = new FakeDebuggerBridge();
    bridge.queuedEvaluations.push(false, false, false);

    const driver = new DesktopCdpBrowserSessionDriver(() => makeWebContents(bridge));
    const result = await driver.run({ type: "waitFor", text: "Loaded", timeoutMs: 320 });

    expect(result).toEqual({
      matched: false,
      selector: null,
      text: "Loaded",
    });
  });

  it("fails when there is no active browser tab", async () => {
    const driver = new DesktopCdpBrowserSessionDriver(() => null);

    await expect(driver.run({ type: "snapshot" })).rejects.toThrow(/No active browser tab/);
  });
});
