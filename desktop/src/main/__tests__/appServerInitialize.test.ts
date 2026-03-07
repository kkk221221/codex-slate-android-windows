// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { createInitializeHandler, isAlreadyInitializedError } from "../appServerInitialize";

const clientInfo = {
  name: "codex-full",
  title: "Codex Full",
  version: "0.1.0",
} as const;

describe("appServerInitialize", () => {
  it("treats an already initialized backend as a successful initialize", async () => {
    const requestInitialize = vi.fn().mockRejectedValueOnce(
      new Error(
        'app-server error response for id=17: {"code":-32600,"message":"Already initialized"}',
      ),
    );
    const notifyInitialized = vi.fn();
    const initialize = createInitializeHandler(requestInitialize, notifyInitialized);

    await expect(
      initialize(clientInfo, { capabilities: { experimentalApi: true } }),
    ).resolves.toEqual({
      userAgent: "codex-full/0.1.0",
    });

    expect(requestInitialize).toHaveBeenCalledTimes(1);
    expect(notifyInitialized).toHaveBeenCalledWith("initialized");
  });

  it("reuses the first successful initialize result across repeated calls", async () => {
    const requestInitialize = vi.fn().mockResolvedValue({
      userAgent: "codex-full-desktop/1.2.3",
    });
    const notifyInitialized = vi.fn();
    const initialize = createInitializeHandler(requestInitialize, notifyInitialized);

    await expect(initialize(clientInfo, { capabilities: { experimentalApi: true } })).resolves.toEqual(
      { userAgent: "codex-full-desktop/1.2.3" },
    );
    await expect(initialize(clientInfo, { capabilities: { experimentalApi: false } })).resolves.toEqual(
      { userAgent: "codex-full-desktop/1.2.3" },
    );

    expect(requestInitialize).toHaveBeenCalledTimes(1);
    expect(notifyInitialized).toHaveBeenCalledTimes(1);
  });

  it("detects the app-server already initialized error shape", () => {
    expect(
      isAlreadyInitializedError(
        'app-server error response for id=17: {"code":-32600,"message":"Already initialized"}',
      ),
    ).toBe(true);
    expect(isAlreadyInitializedError(new Error("ordinary failure"))).toBe(false);
  });
});
