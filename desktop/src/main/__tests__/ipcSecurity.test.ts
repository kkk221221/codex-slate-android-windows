// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import type { IpcMain, IpcMainInvokeEvent, WebContents } from "electron";
import {
  assertTrustedIpcSender,
  isTrustedRendererNavigation,
  parseAppServerRequestInvokePayload,
  secureHandle,
} from "../ipcSecurity";

function makeWebContents(id: number): WebContents {
  const mainFrame = {};
  return {
    id,
    mainFrame,
    isDestroyed: () => false,
  } as unknown as WebContents;
}

function makeInvokeEvent(sender: WebContents): IpcMainInvokeEvent {
  return {
    sender,
    senderFrame: sender.mainFrame,
  } as unknown as IpcMainInvokeEvent;
}

describe("ipcSecurity", () => {
  it("validates trusted sender identity", () => {
    const trusted = makeWebContents(1);
    const trustedEvent = makeInvokeEvent(trusted);
    expect(() => assertTrustedIpcSender(trustedEvent, trusted, "channel")).not.toThrow();

    const untrusted = makeWebContents(2);
    const untrustedEvent = makeInvokeEvent(untrusted);
    expect(() => assertTrustedIpcSender(untrustedEvent, trusted, "channel")).toThrow(
      /sender does not match trusted renderer/,
    );
  });

  it("wraps ipc handlers with sender validation", async () => {
    const trusted = makeWebContents(1);
    const trustedEvent = makeInvokeEvent(trusted);
    const untrustedEvent = makeInvokeEvent(makeWebContents(2));

    let wrappedHandler:
      | ((event: IpcMainInvokeEvent, ...args: unknown[]) => Promise<unknown>)
      | undefined;
    const mainIpc = {
      handle: vi.fn((_channel: string, fn: (event: IpcMainInvokeEvent, ...args: unknown[]) => Promise<unknown>) => {
        wrappedHandler = fn;
      }),
    } as unknown as Pick<IpcMain, "handle">;

    const inner = vi.fn(async (_event: IpcMainInvokeEvent, value: number) => value + 1);
    secureHandle(mainIpc, "test:secure", () => trusted, inner);
    expect(wrappedHandler).toBeDefined();

    await expect(wrappedHandler!(trustedEvent, 1)).resolves.toBe(2);
    await expect(wrappedHandler!(untrustedEvent, 1)).rejects.toThrow(
      /sender does not match trusted renderer/,
    );
  });

  it("enforces appserver request allowlist and params", () => {
    const methodsRequiringObject = [
      "thread/list",
      "account/login/start",
      "account/login/cancel",
      "config/read",
      "config/value/write",
      "config/batchWrite",
      "model/list",
      "mcpServerStatus/list",
      "mcpServer/oauth/login",
      "fuzzyFileSearch",
      "gitDiffToRemote",
      "experimentalFeature/list",
      "feedback/upload",
      "windowsSandbox/setupStart",
    ] as const;
    for (const method of methodsRequiringObject) {
      const parsed = parseAppServerRequestInvokePayload(method, {});
      expect(parsed.method).toBe(method);
    }

    const methodsWithoutParams = [
      "account/logout",
      "configRequirements/read",
      "config/mcpServer/reload",
    ] as const;
    for (const method of methodsWithoutParams) {
      const parsed = parseAppServerRequestInvokePayload(method, undefined);
      expect(parsed.method).toBe(method);
    }

    expect(() =>
      parseAppServerRequestInvokePayload("thread/list", undefined),
    ).toThrow(/must be an object/);
    expect(() =>
      parseAppServerRequestInvokePayload("account/logout", { any: true }),
    ).toThrow(/must be empty/);
    expect(() =>
      parseAppServerRequestInvokePayload("config/mcpServer/reload", { any: true }),
    ).toThrow(/must be empty/);
    expect(() =>
      parseAppServerRequestInvokePayload("account/rateLimits/read", undefined),
    ).toThrow(/method is not allowed/);
    expect(() =>
      parseAppServerRequestInvokePayload("thread/delete", {}),
    ).toThrow(/method is not allowed/);
  });

  it("allows only trusted renderer navigation targets", () => {
    expect(
      isTrustedRendererNavigation("http://localhost:5173/index.html", "http://localhost:5173"),
    ).toBe(true);
    expect(
      isTrustedRendererNavigation("https://example.com", "http://localhost:5173"),
    ).toBe(false);
    expect(
      isTrustedRendererNavigation(
        "file:///D:/github/codex/codex-full/desktop/dist/renderer/index.html",
        "file:///D:/github/codex/codex-full/desktop/dist/renderer/index.html",
      ),
    ).toBe(true);
    expect(
      isTrustedRendererNavigation(
        "file:///D:/github/codex/codex-full/desktop/dist/renderer/evil.html",
        "file:///D:/github/codex/codex-full/desktop/dist/renderer/index.html",
      ),
    ).toBe(false);
  });
});
