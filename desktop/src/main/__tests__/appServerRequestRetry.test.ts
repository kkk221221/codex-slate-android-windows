import { describe, expect, it, vi } from "vitest";
import { isServerOverloadedError, retryOnServerOverloaded } from "../appServerRequestRetry";

describe("appServerRequestRetry", () => {
  it("detects overloaded app-server errors from Error instances", () => {
    expect(isServerOverloadedError(new Error('{"code":-32001,"message":"Server overloaded; retry later."}'))).toBe(true);
    expect(isServerOverloadedError(new Error("something else"))).toBe(false);
  });

  it("retries overloaded requests until they succeed", async () => {
    const operation = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error('{"code":-32001,"message":"Server overloaded; retry later."}'))
      .mockRejectedValueOnce(new Error('{"code":-32001,"message":"Server overloaded; retry later."}'))
      .mockResolvedValue("ok");

    await expect(
      retryOnServerOverloaded(operation, { attempts: 3, initialDelayMs: 1, maxDelayMs: 2 }),
    ).resolves.toBe("ok");
    expect(operation).toHaveBeenCalledTimes(3);
  });

  it("does not retry non-overload errors", async () => {
    const operation = vi.fn<() => Promise<string>>().mockRejectedValue(new Error("boom"));

    await expect(
      retryOnServerOverloaded(operation, { attempts: 3, initialDelayMs: 1, maxDelayMs: 2 }),
    ).rejects.toThrow("boom");
    expect(operation).toHaveBeenCalledTimes(1);
  });
});
