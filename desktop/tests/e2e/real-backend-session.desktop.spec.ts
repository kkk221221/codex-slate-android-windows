import { afterEach, describe, expect, it } from "vitest";
import { launchRealBackendDesktop } from "../../scripts/e2e/realDesktopHarness.mjs";

const ACTIVE_TIMEOUT_MS = 60_000;
const COMPOSER_PLACEHOLDER = "Ask Codex anything, @ to add files, / for commands";

describe("real-e2e desktop session flows with real codex backend", () => {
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
    "sends a prompt through Electron + codex.exe and renders the upstream assistant reply",
    async () => {
      const harness = await launchRealBackendDesktop({
        viewport: { width: 1440, height: 960 },
        upstream: {
          assistantText: "Completed real backend desktop flow.",
        },
      });
      handles.push(harness);

      const { page } = harness;
      await page.getByPlaceholder(COMPOSER_PLACEHOLDER).waitFor({
        timeout: ACTIVE_TIMEOUT_MS,
      });

      const prompt = "Explain the real backend desktop flow.";
      await page.getByPlaceholder(COMPOSER_PLACEHOLDER).fill(prompt);
      await page.locator(".send-btn").click();

      await page.getByText(prompt).waitFor({
        timeout: ACTIVE_TIMEOUT_MS,
      });
      await page.getByText("Completed real backend desktop flow.").waitFor({
        timeout: ACTIVE_TIMEOUT_MS,
      });

      const upstreamRequests = await harness.waitForResponsesRequestCount(1, ACTIVE_TIMEOUT_MS);
      const firstRequest = upstreamRequests[0];

      expect(firstRequest).toBeTruthy();
      expect(firstRequest.body).toMatchObject({
        stream: true,
      });
      expect(JSON.stringify(firstRequest.body)).toContain(prompt);
    },
    120_000,
  );

  it(
    "interrupts an in-flight real backend turn and aborts the upstream response stream",
    async () => {
      const harness = await launchRealBackendDesktop({
        viewport: { width: 1440, height: 960 },
        upstream: {
          assistantText: "This response should be interrupted before completion.",
          responseDelayMs: 15_000,
        },
      });
      handles.push(harness);

      const { page } = harness;
      await page.getByPlaceholder(COMPOSER_PLACEHOLDER).waitFor({
        timeout: ACTIVE_TIMEOUT_MS,
      });

      await page.getByPlaceholder(COMPOSER_PLACEHOLDER).fill("Interrupt the running real backend turn.");
      await page.locator(".send-btn").click();

      await harness.waitForResponsesRequestCount(1, ACTIVE_TIMEOUT_MS);
      await page.locator(".stop-btn").waitFor({
        timeout: ACTIVE_TIMEOUT_MS,
      });
      await page.locator(".stop-btn").click();

      const dialog = page.getByRole("dialog", { name: "Stop running turn" });
      await dialog.waitFor({ timeout: ACTIVE_TIMEOUT_MS });
      await dialog.getByRole("button", { name: "Stop" }).click();

      await page.locator(".send-btn").waitFor({
        timeout: ACTIVE_TIMEOUT_MS,
      });
      await harness.waitForAbortedUpstreamResponseCount(1, ACTIVE_TIMEOUT_MS);

      expect(harness.getAbortedUpstreamResponseCount()).toBeGreaterThan(0);
      expect(await page.locator(".stop-btn").count()).toBe(0);
    },
    120_000,
  );
});
