import { afterEach, describe, expect, it } from "vitest";
import { launchMockDesktop } from "../../scripts/e2e/realDesktopHarness.mjs";

const ACTIVE_TIMEOUT_MS = 20_000;

describe("real-e2e desktop session flows", () => {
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
    "runs the real session send -> approval -> complete flow through Electron",
    async () => {
      const harness = await launchMockDesktop({
        viewport: { width: 1440, height: 960 },
      });
      handles.push(harness);

      const { page } = harness;
      await page.getByPlaceholder("Ask Codex anything, @ to add files, / for commands").waitFor({
        timeout: ACTIVE_TIMEOUT_MS,
      });

      const composer = page.locator(".compose-box");
      await composer.getByRole("button", { name: "Code", exact: true }).click();
      await page.locator(".popover--mode").getByRole("button", { name: /^Plan\b/ }).click();
      await composer.getByRole("button", { name: "Plan", exact: true }).waitFor({
        timeout: ACTIVE_TIMEOUT_MS,
      });

      await composer.getByRole("button", { name: "GPT-5 Codex", exact: true }).waitFor({
        timeout: ACTIVE_TIMEOUT_MS,
      });
      await composer.getByRole("button", { name: "GPT-5 Codex", exact: true }).click();
      await page.locator(".popover--model").getByRole("button", { name: /GPT-4.1 mini/ }).click();
      await composer.getByRole("button", { name: "GPT-4.1 mini", exact: true }).waitFor({
        timeout: ACTIVE_TIMEOUT_MS,
      });

      await page
        .getByPlaceholder("Ask Codex anything, @ to add files, / for commands")
        .fill("Run the desktop integration flow");
      await page.locator(".send-btn").click();

      await page.getByText("Run the desktop integration flow").waitFor({
        timeout: ACTIVE_TIMEOUT_MS,
      });
      await page.getByRole("button", { name: "Approve once" }).waitFor({
        timeout: ACTIVE_TIMEOUT_MS,
      });

      await page.getByRole("button", { name: "Approve once" }).click();

      await page.getByText("Approval request cleared").waitFor({
        timeout: ACTIVE_TIMEOUT_MS,
      });
      await page.getByText("Completed mock desktop flow after approval.").waitFor({
        timeout: ACTIVE_TIMEOUT_MS,
      });
      await page.locator(".session-toolbar__title", { hasText: "Mock desktop thread" }).waitFor({
        timeout: ACTIVE_TIMEOUT_MS,
      });
      expect(await page.locator(".send-btn").count()).toBeGreaterThan(0);
    },
    90_000,
  );

  it(
    "runs the real session interrupt flow through Electron",
    async () => {
      const harness = await launchMockDesktop({
        viewport: { width: 1440, height: 960 },
        requireApproval: false,
        completionDelayMs: 6_000,
      });
      handles.push(harness);

      const { page } = harness;
      await page.getByPlaceholder("Ask Codex anything, @ to add files, / for commands").waitFor({
        timeout: ACTIVE_TIMEOUT_MS,
      });

      await page
        .getByPlaceholder("Ask Codex anything, @ to add files, / for commands")
        .fill("Interrupt this running turn");
      await page.locator(".send-btn").click();

      await page.getByRole("button", { name: "Stop" }).waitFor({
        timeout: ACTIVE_TIMEOUT_MS,
      });
      await page.getByRole("button", { name: "Stop" }).click();

      const dialog = page.getByRole("dialog", { name: "Stop running turn" });
      await dialog.waitFor({ timeout: ACTIVE_TIMEOUT_MS });
      await dialog.getByRole("button", { name: "Stop" }).click();

      await page.getByText("Interrupted mock desktop flow.").waitFor({
        timeout: ACTIVE_TIMEOUT_MS,
      });
      await page.locator(".send-btn").waitFor({ timeout: ACTIVE_TIMEOUT_MS });
      expect(await page.locator(".stop-btn").count()).toBe(0);
    },
    90_000,
  );
});
