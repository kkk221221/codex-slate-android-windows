import { afterEach, describe, expect, it } from "vitest";
import { launchMockDesktop } from "../../scripts/visual/realDesktopHarness.mjs";

const ACTIVE_TIMEOUT_MS = 20_000;

async function waitForRuntimeChip(page, runtimePhase, connectionState, timeout = ACTIVE_TIMEOUT_MS) {
  await page.waitForFunction(
    ({ runtimePhase: expectedRuntime, connectionState: expectedConnection }) => {
      const node = document.querySelector(".runtime-chip");
      if (!node) {
        return false;
      }
      const text = node.textContent ?? "";
      return text.includes(`runtime: ${expectedRuntime}`) && text.includes(`connection: ${expectedConnection}`);
    },
    { runtimePhase, connectionState },
    { timeout },
  );
}

async function initializeDesktop(page) {
  await page.getByRole("button", { name: /^Initialize$/i }).click();
}

async function openAgentSettings(page) {
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("button", { name: "Agent", exact: true }).click();
}

async function fillDeveloperInstructions(page, value) {
  const label = page.getByText("Developer Instructions", { exact: true });
  const field = label.locator("xpath=following::textarea[1]");
  await field.fill(value);
}

describe("real-e2e desktop flows", () => {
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
    "covers initialize -> open session -> approval submit -> settings save",
    async () => {
      const harness = await launchMockDesktop({
        viewport: { width: 1360, height: 900 },
        saveDelayMs: 220,
      });
      handles.push(harness);
      const { page } = harness;

      await page.waitForSelector("text=State Flow Console", { timeout: ACTIVE_TIMEOUT_MS });

      await initializeDesktop(page);
      await waitForRuntimeChip(page, "resumed", "ready");

      const prompt = page.locator("#prompt");
      await prompt.fill("run real desktop approval flow");
      await page.getByRole("button", { name: /^Run Turn$/i }).click();

      await waitForRuntimeChip(page, "running", "ready");
      await page.waitForSelector("button:has-text('accept')", { timeout: ACTIVE_TIMEOUT_MS });
      await page.getByRole("button", { name: "accept", exact: true }).first().click();

      await waitForRuntimeChip(page, "resumed", "ready");
      await page.waitForSelector("button:has-text('accept')", {
        state: "detached",
        timeout: ACTIVE_TIMEOUT_MS,
      });

      await openAgentSettings(page);
      await fillDeveloperInstructions(page, "saved from real-e2e desktop test");
      await page.getByRole("button", { name: /Save Agent/i }).click();

      await page.waitForSelector("text=Saved to", { timeout: ACTIVE_TIMEOUT_MS });
      const success = page.getByText(/Saved to/i).first();
      expect(await success.isVisible()).toBe(true);
    },
    90_000,
  );

  it(
    "covers reconnect + interrupt basic recovery chain",
    async () => {
      const harness = await launchMockDesktop({
        viewport: { width: 1320, height: 860 },
        initFailFirst: true,
        interruptDelayMs: 350,
      });
      handles.push(harness);
      const { page } = harness;

      await page.waitForSelector("text=State Flow Console", { timeout: ACTIVE_TIMEOUT_MS });

      await initializeDesktop(page);
      await page.waitForSelector("text=mock initialize failed once", { timeout: ACTIVE_TIMEOUT_MS });
      await waitForRuntimeChip(page, "error", "error");

      await initializeDesktop(page);
      await waitForRuntimeChip(page, "resumed", "ready");

      await page.locator("#prompt").fill("interrupt this running turn");
      await page.getByRole("button", { name: /^Run Turn$/i }).click();
      await waitForRuntimeChip(page, "running", "ready");

      await page.getByRole("button", { name: /^Interrupt$/i }).click();
      await page.waitForSelector("button:has-text('Interrupting...')", { timeout: 5_000 }).catch(() => {});
      await waitForRuntimeChip(page, "resumed", "ready");

      const composerState = page.locator(".composer-state");
      const stateText = (await composerState.textContent()) ?? "";
      expect(stateText.toLowerCase()).toContain("interrupted");
    },
    90_000,
  );

  it(
    "applies settings feature gates for usage/skills/remote in real desktop flow",
    async () => {
      const harness = await launchMockDesktop({
        viewport: { width: 1320, height: 860 },
        disableSettingsDomains: ["usage", "skills", "remote"],
      });
      handles.push(harness);
      const { page } = harness;

      await page.waitForSelector("text=State Flow Console", { timeout: ACTIVE_TIMEOUT_MS });

      await page.getByRole("button", { name: "Settings", exact: true }).click();

      expect(await page.getByRole("button", { name: "Usage", exact: true }).count()).toBe(0);
      expect(await page.getByRole("button", { name: "Skills", exact: true }).count()).toBe(0);
      expect(await page.getByRole("button", { name: "Remote Connections", exact: true }).count()).toBe(0);

      const saveGeneral = page.getByRole("button", { name: /Save General/i });
      await saveGeneral.click();
      await page.waitForSelector("text=Saved to", { timeout: ACTIVE_TIMEOUT_MS });
    },
    90_000,
  );
});
