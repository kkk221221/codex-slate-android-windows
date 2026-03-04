import { afterEach, describe, expect, it } from "vitest";
import { launchMockDesktop } from "../../scripts/visual/realDesktopHarness.mjs";

const ACTIVE_TIMEOUT_MS = 20_000;

describe("real-e2e desktop vendor smoke", () => {
  const handles: Array<{ close: () => Promise<void> }> = [];

  afterEach(async () => {
    while (handles.length > 0) {
      const handle = handles.pop();
      if (handle) {
        await handle.close();
      }
    }
  });

  it(
    "launches vendor frontend as the only UI runtime",
    async () => {
      const harness = await launchMockDesktop({
        uiMode: "vendor",
        viewport: { width: 1320, height: 860 },
      });
      handles.push(harness);

      const { page } = harness;
      await page.waitForSelector("#root", { timeout: ACTIVE_TIMEOUT_MS });

      const title = await page.title();
      expect(title).toBe("Codex");

      const url = page.url();
      expect(url).toContain("vendor/original-webview/index.html");
    },
    90_000,
  );
});
