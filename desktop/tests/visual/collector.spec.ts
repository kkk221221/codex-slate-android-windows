import path from "node:path";
import os from "node:os";
import { afterEach, describe, expect, it } from "vitest";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { collectSnapshots } from "../../scripts/visual/collectSnapshots.mjs";
import { resolveSnapshotFilePath } from "../../scripts/visual/snapshotMatrix.mjs";

const cleanupDirs: string[] = [];

afterEach(async () => {
  while (cleanupDirs.length > 0) {
    const dir = cleanupDirs.pop();
    if (dir) {
      await rm(dir, { recursive: true, force: true });
    }
  }
});

function makeTempDir(prefix: string) {
  return mkdtemp(path.join(os.tmpdir(), prefix));
}

function readPngSize(buffer: Uint8Array): { width: number; height: number } {
  const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
  for (let i = 0; i < PNG_SIGNATURE.length; i += 1) {
    if (buffer[i] !== PNG_SIGNATURE[i]) {
      throw new Error("Invalid PNG signature");
    }
  }

  const ihdrOffset = 8;
  const chunkType = String.fromCharCode(
    buffer[ihdrOffset + 4],
    buffer[ihdrOffset + 5],
    buffer[ihdrOffset + 6],
    buffer[ihdrOffset + 7],
  );
  if (chunkType !== "IHDR") {
    throw new Error("PNG IHDR chunk not found");
  }

  const width =
    (buffer[ihdrOffset + 8] << 24) |
    (buffer[ihdrOffset + 9] << 16) |
    (buffer[ihdrOffset + 10] << 8) |
    buffer[ihdrOffset + 11];
  const height =
    (buffer[ihdrOffset + 12] << 24) |
    (buffer[ihdrOffset + 13] << 16) |
    (buffer[ihdrOffset + 14] << 8) |
    buffer[ihdrOffset + 15];

  return { width: width >>> 0, height: height >>> 0 };
}

it("collects snapshots from a custom matrix and writes png files", async () => {
  const tempDir = await makeTempDir("codex-visual-collector-");
  cleanupDirs.push(tempDir);

  const matrixPath = path.join(tempDir, "snapshot-matrix.csv");
  const outputRoot = path.join(tempDir, "baseline");
  const matrixContent = `"host","theme","page","state","snapshot_path","status"
"electron","light","shell-main","default","snapshots/electron/light/shell-main/default.png","pending"
"browser","dark","settings-home","loading","snapshots/browser/dark/settings-home/loading.png","pending"
"extension","light","settings-home","focus","snapshots/extension/light/settings-home/focus.png","pending"
`;
  await writeFile(matrixPath, matrixContent, "utf8");

  const summary = await collectSnapshots({
    matrixPath,
    outputRoot,
    width: 960,
    height: 540,
    limit: 0,
    hosts: ["electron", "browser", "extension"],
  });

  expect(summary.generatedCount).toBe(3);
  expect(summary.coverageRatio).toBe(1);
  expect(summary.hostCoverage).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ host: "electron", targetCount: 1, generatedCount: 1 }),
      expect.objectContaining({ host: "browser", targetCount: 1, generatedCount: 1 }),
      expect.objectContaining({ host: "extension", targetCount: 1, generatedCount: 1 }),
    ]),
  );

  for (const row of summary.generated) {
    const snapshotPath = resolveSnapshotFilePath(outputRoot, row.snapshotPath);
    const png = readPngSize(await readFile(snapshotPath));
    expect(png.width).toBe(960);
    expect(png.height).toBe(540);
  }
});

describe("matrix integration", () => {
  it("can batch-collect from baseline snapshot matrix using filters", async () => {
    const tempDir = await makeTempDir("codex-visual-matrix-");
    cleanupDirs.push(tempDir);

    const matrixPath = path.resolve("..", "baseline", "visual-regression", "snapshot-matrix.csv");
    const outputRoot = path.join(tempDir, "generated");
    const summary = await collectSnapshots({
      matrixPath,
      outputRoot,
      host: "electron",
      theme: "light",
      limit: 6,
      width: 640,
      height: 360,
    });

    expect(summary.generatedCount).toBe(6);
    expect(summary.generated.every((entry) => entry.host === "electron")).toBe(true);
    expect(summary.generated.every((entry) => entry.theme === "light")).toBe(true);
  });
});
