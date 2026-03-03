import path from "node:path";
import os from "node:os";
import { afterEach, describe, expect, it } from "vitest";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { collectSnapshots } from "../../scripts/visual/collectSnapshots.mjs";
import { compareSnapshots } from "../../scripts/visual/compareSnapshots.mjs";
import { decodePngRgba, encodePngRgba } from "../../scripts/visual/pngCodec.mjs";

const cleanupDirs: string[] = [];

afterEach(async () => {
  while (cleanupDirs.length > 0) {
    const dir = cleanupDirs.pop();
    if (dir) {
      await rm(dir, { recursive: true, force: true });
    }
  }
});

async function makeTempDir(prefix: string) {
  const dir = await mkdtemp(path.join(os.tmpdir(), prefix));
  cleanupDirs.push(dir);
  return dir;
}

async function writeMatrix(tempDir: string, status = "approved") {
  const matrixPath = path.join(tempDir, "snapshot-matrix.csv");
  const matrixContent = `"host","theme","page","state","snapshot_path","status"
"electron","light","shell-main","default","snapshots/electron/light/shell-main/default.png","${status}"
`;
  await writeFile(matrixPath, matrixContent, "utf8");
  return matrixPath;
}

async function copyBaselineToActual(
  baselineRoot: string,
  actualRoot: string,
  relativeSnapshotPath: string,
) {
  const baselinePath = path.join(baselineRoot, ...relativeSnapshotPath.split("/"));
  const actualPath = path.join(actualRoot, ...relativeSnapshotPath.split("/"));
  await mkdir(path.dirname(actualPath), { recursive: true });
  await copyFile(baselinePath, actualPath);
}

async function mutateActualImage(
  actualRoot: string,
  relativeSnapshotPath: string,
  mutationRect: { xStart: number; xEnd: number; yStart: number; yEnd: number },
) {
  const actualPath = path.join(actualRoot, ...relativeSnapshotPath.split("/"));
  const decoded = decodePngRgba(await readFile(actualPath));
  const width = decoded.width;
  for (let y = mutationRect.yStart; y < mutationRect.yEnd; y += 1) {
    for (let x = mutationRect.xStart; x < mutationRect.xEnd; x += 1) {
      const offset = (y * width + x) * 4;
      decoded.data[offset] = 255;
      decoded.data[offset + 1] = 0;
      decoded.data[offset + 2] = 0;
      decoded.data[offset + 3] = 255;
    }
  }
  await writeFile(actualPath, encodePngRgba(decoded));
}

describe("compareSnapshots", () => {
  it("rejects identical baseline and actual roots", async () => {
    const tempDir = await makeTempDir("codex-visual-compare-path-");
    const matrixPath = await writeMatrix(tempDir);

    await expect(
      compareSnapshots({
        matrixPath,
        baselineRoot: path.join(tempDir, "same-root"),
        actualRoot: path.join(tempDir, "same-root"),
        diffRoot: path.join(tempDir, "diff"),
        maskConfigPath: null,
        writeDiff: false,
        failOnMissing: true,
        maxDiffPixels: 0,
        maxDiffRatio: 0,
        channelTolerance: 0,
        limit: 0,
        statuses: ["approved"],
      }),
    ).rejects.toThrow(/baseline-root and actual-root/i);
  });

  it("accepts masked dynamic region changes with real desktop screenshots", async () => {
    const tempDir = await makeTempDir("codex-visual-compare-pass-");
    const matrixPath = await writeMatrix(tempDir);
    const baselineRoot = path.join(tempDir, "baseline");
    const actualRoot = path.join(tempDir, "actual");
    const diffRoot = path.join(tempDir, "diff");
    const maskConfigPath = path.join(tempDir, "mask.json");

    await writeFile(
      maskConfigPath,
      JSON.stringify(
        {
          thresholds: {
            maxDiffPixels: 0,
            maxDiffRatio: 0,
            channelTolerance: 4,
          },
          rules: [
            {
              name: "volatile-clock",
              match: { page: "*", state: "*" },
              rects: [{ x: "76%", y: "0%", width: "24%", height: "16%" }],
            },
          ],
        },
        null,
        2,
      ),
      "utf8",
    );

    await collectSnapshots({
      matrixPath,
      outputRoot: baselineRoot,
      width: 960,
      height: 540,
      limit: 1,
      host: "electron",
      theme: "light",
      statuses: ["approved"],
    });

    await copyBaselineToActual(
      baselineRoot,
      actualRoot,
      "snapshots/electron/light/shell-main/default.png",
    );
    await mutateActualImage(actualRoot, "snapshots/electron/light/shell-main/default.png", {
      xStart: 760,
      xEnd: 930,
      yStart: 8,
      yEnd: 70,
    });

    const summary = await compareSnapshots({
      matrixPath,
      baselineRoot,
      actualRoot,
      diffRoot,
      maskConfigPath,
      writeDiff: true,
      failOnMissing: true,
      maxDiffPixels: 0,
      maxDiffRatio: 0,
      channelTolerance: 4,
      limit: 1,
      statuses: ["approved"],
    });

    expect(summary.pass).toBe(true);
    expect(summary.failedCount).toBe(0);
    expect(summary.results[0]?.maskRects).toBe(1);
  });

  it("fails when changes are outside masked regions", async () => {
    const tempDir = await makeTempDir("codex-visual-compare-fail-");
    const matrixPath = await writeMatrix(tempDir);
    const baselineRoot = path.join(tempDir, "baseline");
    const actualRoot = path.join(tempDir, "actual");
    const diffRoot = path.join(tempDir, "diff");
    const maskConfigPath = path.join(tempDir, "mask.json");

    await writeFile(
      maskConfigPath,
      JSON.stringify(
        {
          thresholds: {
            maxDiffPixels: 0,
            maxDiffRatio: 0,
            channelTolerance: 4,
          },
          rules: [
            {
              name: "volatile-clock",
              match: { page: "*", state: "*" },
              rects: [{ x: "76%", y: "0%", width: "24%", height: "16%" }],
            },
          ],
        },
        null,
        2,
      ),
      "utf8",
    );

    await collectSnapshots({
      matrixPath,
      outputRoot: baselineRoot,
      width: 960,
      height: 540,
      limit: 1,
      host: "electron",
      theme: "light",
      statuses: ["approved"],
    });

    await copyBaselineToActual(
      baselineRoot,
      actualRoot,
      "snapshots/electron/light/shell-main/default.png",
    );
    await mutateActualImage(actualRoot, "snapshots/electron/light/shell-main/default.png", {
      xStart: 40,
      xEnd: 120,
      yStart: 130,
      yEnd: 170,
    });

    const summary = await compareSnapshots({
      matrixPath,
      baselineRoot,
      actualRoot,
      diffRoot,
      maskConfigPath,
      writeDiff: true,
      failOnMissing: true,
      maxDiffPixels: 0,
      maxDiffRatio: 0,
      channelTolerance: 4,
      limit: 1,
      statuses: ["approved"],
    });

    expect(summary.pass).toBe(false);
    expect(summary.failedCount).toBe(1);
    expect(summary.results[0]?.diffPixels).toBeGreaterThan(0);
  });

  it("defaults to captured+approved statuses and reports coverage", async () => {
    const tempDir = await makeTempDir("codex-visual-compare-coverage-");
    const matrixPath = await writeMatrix(tempDir, "captured");
    const baselineRoot = path.join(tempDir, "baseline");
    const actualRoot = path.join(tempDir, "actual");

    await collectSnapshots({
      matrixPath,
      outputRoot: baselineRoot,
      width: 800,
      height: 450,
      limit: 1,
      host: "electron",
      theme: "light",
    });
    await copyBaselineToActual(
      baselineRoot,
      actualRoot,
      "snapshots/electron/light/shell-main/default.png",
    );

    const summary = await compareSnapshots({
      matrixPath,
      baselineRoot,
      actualRoot,
      diffRoot: path.join(tempDir, "diff"),
      maskConfigPath: null,
      writeDiff: false,
      failOnMissing: true,
      maxDiffPixels: 0,
      maxDiffRatio: 0,
      channelTolerance: 0,
      limit: 1,
    });

    expect(summary.pass).toBe(true);
    expect(summary.targetCount).toBe(1);
    expect(summary.artifactReadyCount).toBe(1);
    expect(summary.coverageRatio).toBe(1);
    expect(summary.coverageByStatus).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          key: "captured",
          targetCount: 1,
          comparedCount: 1,
          coverageRatio: 1,
        }),
      ]),
    );
  });
});
