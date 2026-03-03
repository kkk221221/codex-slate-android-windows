import { describe, expect, it } from "vitest";
import { resolveWindowType } from "../../ui/host/windowType";

describe("resolveWindowType", () => {
  it("resolves electron when codex bridge exists", () => {
    const type = resolveWindowType({
      userAgent: "Mozilla/5.0",
      protocol: "https:",
      hasCodexBridge: true,
      hasChromeRuntimeId: false,
      hasBrowserRuntimeId: false,
    });
    expect(type).toBe("electron");
  });

  it("resolves extension for extension protocol", () => {
    const type = resolveWindowType({
      userAgent: "Mozilla/5.0",
      protocol: "chrome-extension:",
      hasCodexBridge: false,
      hasChromeRuntimeId: false,
      hasBrowserRuntimeId: false,
    });
    expect(type).toBe("extension");
  });

  it("falls back to browser when no electron or extension signal exists", () => {
    const type = resolveWindowType({
      userAgent: "Mozilla/5.0",
      protocol: "https:",
      hasCodexBridge: false,
      hasChromeRuntimeId: false,
      hasBrowserRuntimeId: false,
    });
    expect(type).toBe("browser");
  });
});
