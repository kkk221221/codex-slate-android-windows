import path from "node:path";
import { readFile, rm } from "node:fs/promises";
import { afterEach, describe, expect, it } from "vitest";
import { launchMockDesktop } from "../../scripts/e2e/realDesktopHarness.mjs";

const ACTIVE_TIMEOUT_MS = 20_000;
const COMPOSER_PLACEHOLDER = "Ask Codex anything, @ to add files, / for commands";

describe("real-e2e desktop workspace directory persistence", () => {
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
    "persists an added directory across desktop restart",
    async () => {
      const first = await launchMockDesktop({
        viewport: { width: 1440, height: 960 },
      });
      handles.push(first);

      const pickedRoot = path.join(first.workspaceRoot, "11");
      const statePath = path.join(first.codexHomeRoot, ".codex-global-state.json");

      await first.electronApp.evaluate(async ({ dialog }, rootPath) => {
        dialog.showOpenDialog = async () => ({
          canceled: false,
          filePaths: [rootPath],
        });
      }, pickedRoot);

      const { page } = first;
      await page.getByPlaceholder(COMPOSER_PLACEHOLDER).waitFor({
        timeout: ACTIVE_TIMEOUT_MS,
      });

      await page.getByRole("button", { name: "Add directory" }).click();
      await page.getByRole("button", { name: "11", exact: true }).waitFor({
        timeout: ACTIVE_TIMEOUT_MS,
      });

      const stateAfterCreate = JSON.parse(await readFile(statePath, "utf8"));
      expect(stateAfterCreate["workspace-projects"]).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            name: "11",
            primaryRoot: pickedRoot,
          }),
        ]),
      );

      await first.electronApp.close();

      const second = await launchMockDesktop({
        viewport: { width: 1440, height: 960 },
        env: {
          CODEX_HOME: first.codexHomeRoot,
        },
      });
      handles.push(second);

      await second.page.getByPlaceholder(COMPOSER_PLACEHOLDER).waitFor({
        timeout: ACTIVE_TIMEOUT_MS,
      });
      await second.page.getByRole("button", { name: "11", exact: true }).waitFor({
        timeout: ACTIVE_TIMEOUT_MS,
      });

      await rm(first.tempRoot, { recursive: true, force: true }).catch(() => {});
    },
    120_000,
  );
});
