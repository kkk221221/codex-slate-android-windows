import path from "node:path";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { decodePngRgba, encodePngRgba } from "./pngCodec.mjs";
import {
  loadSnapshotMatrix,
  resolveSnapshotFilePath,
  selectSnapshotRows,
} from "./snapshotMatrix.mjs";

function parseArgs(argv) {
  const options = {
    matrixPath: path.resolve("..", "baseline", "visual-regression", "snapshot-matrix.csv"),
    baselineRoot: path.resolve("..", "baseline", "visual-regression"),
    actualRoot: path.resolve("..", "artifacts", "visual-regression", "actual"),
    diffRoot: null,
    maskConfigPath: null,
    limit: 0,
    host: undefined,
    theme: undefined,
    page: undefined,
    state: undefined,
    statuses: ["captured", "approved"],
    maxDiffPixels: undefined,
    maxDiffRatio: undefined,
    channelTolerance: undefined,
    writeDiff: true,
    failOnMissing: true,
    reportPath: null,
    quiet: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--") {
      continue;
    }
    if (token === "--matrix") {
      options.matrixPath = path.resolve(argv[i + 1]);
      i += 1;
      continue;
    }
    if (token === "--baseline-root") {
      options.baselineRoot = path.resolve(argv[i + 1]);
      i += 1;
      continue;
    }
    if (token === "--actual-root") {
      options.actualRoot = path.resolve(argv[i + 1]);
      i += 1;
      continue;
    }
    if (token === "--diff-root") {
      options.diffRoot = path.resolve(argv[i + 1]);
      i += 1;
      continue;
    }
    if (token === "--mask-config") {
      options.maskConfigPath = path.resolve(argv[i + 1]);
      i += 1;
      continue;
    }
    if (token === "--limit") {
      options.limit = Number(argv[i + 1]);
      i += 1;
      continue;
    }
    if (token === "--host") {
      options.host = argv[i + 1];
      i += 1;
      continue;
    }
    if (token === "--theme") {
      options.theme = argv[i + 1];
      i += 1;
      continue;
    }
    if (token === "--page") {
      options.page = argv[i + 1];
      i += 1;
      continue;
    }
    if (token === "--state") {
      options.state = argv[i + 1];
      i += 1;
      continue;
    }
    if (token === "--statuses") {
      options.statuses = argv[i + 1]
        .split(",")
        .map((value) => value.trim().toLowerCase())
        .filter(Boolean);
      i += 1;
      continue;
    }
    if (token === "--max-diff-pixels") {
      options.maxDiffPixels = Number(argv[i + 1]);
      i += 1;
      continue;
    }
    if (token === "--max-diff-ratio") {
      options.maxDiffRatio = Number(argv[i + 1]);
      i += 1;
      continue;
    }
    if (token === "--channel-tolerance") {
      options.channelTolerance = Number(argv[i + 1]);
      i += 1;
      continue;
    }
    if (token === "--report") {
      options.reportPath = path.resolve(argv[i + 1]);
      i += 1;
      continue;
    }
    if (token === "--no-diff") {
      options.writeDiff = false;
      continue;
    }
    if (token === "--allow-missing") {
      options.failOnMissing = false;
      continue;
    }
    if (token === "--quiet") {
      options.quiet = true;
      continue;
    }
    throw new Error(`Unknown argument: ${token}`);
  }

  return options;
}

function normalizePathForCompare(value) {
  const normalized = path.normalize(path.resolve(value));
  if (process.platform === "win32") {
    return normalized.toLowerCase();
  }
  return normalized;
}

function parseRectValue(value, size) {
  if (typeof value === "number") {
    return value;
  }
  if (typeof value === "string" && value.trim().endsWith("%")) {
    const ratio = Number(value.slice(0, -1));
    return (ratio / 100) * size;
  }
  return Number(value);
}

function globMatch(pattern, value) {
  if (pattern === "*" || pattern === undefined || pattern === null) {
    return true;
  }
  const escaped = String(pattern).replace(/[.+?^${}()|[\]\\]/gu, "\\$&").replace(/\*/gu, ".*");
  return new RegExp(`^${escaped}$`, "iu").test(value);
}

function toMaskRules(config) {
  if (!config || typeof config !== "object") {
    return [];
  }
  if (!Array.isArray(config.rules)) {
    return [];
  }
  return config.rules.filter((rule) => rule && rule.enabled !== false);
}

async function loadMaskConfig(maskConfigPath) {
  if (!maskConfigPath) {
    return {};
  }
  const text = await readFile(maskConfigPath, "utf8");
  return JSON.parse(text);
}

function resolveMaskRects(row, width, height, config) {
  const rules = toMaskRules(config);
  const rects = [];
  for (const rule of rules) {
    const match = rule.match ?? {};
    if (!globMatch(match.host, row.host)) {
      continue;
    }
    if (!globMatch(match.theme, row.theme)) {
      continue;
    }
    if (!globMatch(match.page, row.page)) {
      continue;
    }
    if (!globMatch(match.state, row.state)) {
      continue;
    }
    if (!Array.isArray(rule.rects)) {
      continue;
    }
    for (const rect of rule.rects) {
      const x = parseRectValue(rect.x, width);
      const y = parseRectValue(rect.y, height);
      const rectWidth = parseRectValue(rect.width, width);
      const rectHeight = parseRectValue(rect.height, height);
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(rectWidth) || !Number.isFinite(rectHeight)) {
        continue;
      }
      rects.push({ x, y, width: rectWidth, height: rectHeight });
    }
  }
  return rects;
}

function buildMask(width, height, rects) {
  const mask = new Uint8Array(width * height);
  for (const rect of rects) {
    const xStart = Math.max(0, Math.floor(rect.x));
    const yStart = Math.max(0, Math.floor(rect.y));
    const xEnd = Math.min(width, Math.ceil(rect.x + rect.width));
    const yEnd = Math.min(height, Math.ceil(rect.y + rect.height));
    for (let y = yStart; y < yEnd; y += 1) {
      const rowOffset = y * width;
      for (let x = xStart; x < xEnd; x += 1) {
        mask[rowOffset + x] = 1;
      }
    }
  }
  return mask;
}

function compareImagePixels(baseline, actual, options) {
  if (baseline.width !== actual.width || baseline.height !== actual.height) {
    throw new Error(
      `Image dimensions mismatch: baseline=${baseline.width}x${baseline.height}, actual=${actual.width}x${actual.height}`,
    );
  }
  const width = baseline.width;
  const height = baseline.height;
  const mask = options.mask ?? new Uint8Array(width * height);
  const tolerance = Number(options.channelTolerance ?? 0);
  const diffImage = new Uint8Array(width * height * 4);
  let diffPixels = 0;
  let maskedPixels = 0;

  for (let pixelIndex = 0; pixelIndex < width * height; pixelIndex += 1) {
    const offset = pixelIndex * 4;
    const dr = Math.abs(actual.data[offset] - baseline.data[offset]);
    const dg = Math.abs(actual.data[offset + 1] - baseline.data[offset + 1]);
    const db = Math.abs(actual.data[offset + 2] - baseline.data[offset + 2]);
    const da = Math.abs(actual.data[offset + 3] - baseline.data[offset + 3]);
    const changed = dr > tolerance || dg > tolerance || db > tolerance || da > tolerance;
    const masked = mask[pixelIndex] === 1;

    if (masked) {
      maskedPixels += 1;
      diffImage[offset] = Math.round(actual.data[offset] * 0.45);
      diffImage[offset + 1] = Math.round(actual.data[offset + 1] * 0.45);
      diffImage[offset + 2] = 220;
      diffImage[offset + 3] = 255;
      continue;
    }

    if (changed) {
      diffPixels += 1;
      diffImage[offset] = 255;
      diffImage[offset + 1] = 48;
      diffImage[offset + 2] = 48;
      diffImage[offset + 3] = 255;
    } else {
      const gray = Math.round(
        baseline.data[offset] * 0.3 + baseline.data[offset + 1] * 0.59 + baseline.data[offset + 2] * 0.11,
      );
      diffImage[offset] = gray;
      diffImage[offset + 1] = gray;
      diffImage[offset + 2] = gray;
      diffImage[offset + 3] = 255;
    }
  }

  return {
    width,
    height,
    diffPixels,
    maskedPixels,
    comparedPixels: width * height - maskedPixels,
    diffRatio: diffPixels / Math.max(1, width * height - maskedPixels),
    diffImage,
  };
}

function resolveThresholds(options, config) {
  const configThresholds = config?.thresholds ?? {};
  const configStatusThresholds = config?.statusThresholds ?? {};
  const statusThresholds = {};
  for (const [status, override] of Object.entries(configStatusThresholds)) {
    if (!override || typeof override !== "object") {
      continue;
    }
    statusThresholds[String(status).toLowerCase()] = {
      maxDiffPixels: Number.isFinite(Number(override.maxDiffPixels))
        ? Number(override.maxDiffPixels)
        : undefined,
      maxDiffRatio: Number.isFinite(Number(override.maxDiffRatio))
        ? Number(override.maxDiffRatio)
        : undefined,
      channelTolerance: Number.isFinite(Number(override.channelTolerance))
        ? Number(override.channelTolerance)
        : undefined,
    };
  }
  return {
    maxDiffPixels: Number.isFinite(options.maxDiffPixels) ? Number(options.maxDiffPixels) : Number(configThresholds.maxDiffPixels ?? 0),
    maxDiffRatio: Number.isFinite(options.maxDiffRatio) ? Number(options.maxDiffRatio) : Number(configThresholds.maxDiffRatio ?? 0),
    channelTolerance: Number.isFinite(options.channelTolerance)
      ? Number(options.channelTolerance)
      : Number(configThresholds.channelTolerance ?? 0),
    statusThresholds,
  };
}

function resolveThresholdsForRow(baseThresholds, row) {
  const statusKey = String(row.status ?? "").toLowerCase();
  const statusOverride = baseThresholds.statusThresholds?.[statusKey];
  if (!statusOverride) {
    return {
      maxDiffPixels: baseThresholds.maxDiffPixels,
      maxDiffRatio: baseThresholds.maxDiffRatio,
      channelTolerance: baseThresholds.channelTolerance,
    };
  }
  return {
    maxDiffPixels: Number.isFinite(statusOverride.maxDiffPixels)
      ? Number(statusOverride.maxDiffPixels)
      : baseThresholds.maxDiffPixels,
    maxDiffRatio: Number.isFinite(statusOverride.maxDiffRatio)
      ? Number(statusOverride.maxDiffRatio)
      : baseThresholds.maxDiffRatio,
    channelTolerance: Number.isFinite(statusOverride.channelTolerance)
      ? Number(statusOverride.channelTolerance)
      : baseThresholds.channelTolerance,
  };
}

function label(row) {
  return `${row.host}/${row.theme}/${row.page}/${row.state}`;
}

function hasComparedPixels(result) {
  return typeof result?.comparedPixels === "number";
}

function buildCoverageRows(selectedRows, comparisons, keyFromRow) {
  const map = new Map();
  for (const row of selectedRows) {
    const key = keyFromRow(row);
    const current = map.get(key) ?? {
      key,
      targetCount: 0,
      comparedCount: 0,
      failedCount: 0,
      coverageRatio: 0,
    };
    current.targetCount += 1;
    map.set(key, current);
  }
  for (const result of comparisons) {
    const key = keyFromRow(result.row);
    const current = map.get(key) ?? {
      key,
      targetCount: 0,
      comparedCount: 0,
      failedCount: 0,
      coverageRatio: 0,
    };
    if (hasComparedPixels(result)) {
      current.comparedCount += 1;
    }
    if (result.pass === false) {
      current.failedCount += 1;
    }
    map.set(key, current);
  }
  return [...map.values()]
    .map((entry) => ({
      ...entry,
      coverageRatio: entry.comparedCount / Math.max(1, entry.targetCount),
    }))
    .sort((left, right) => String(left.key).localeCompare(String(right.key)));
}

export async function compareSnapshots(options) {
  if (
    normalizePathForCompare(options.baselineRoot) ===
    normalizePathForCompare(options.actualRoot)
  ) {
    throw new Error(
      "baseline-root and actual-root must point to different directories to avoid self-compare.",
    );
  }

  const maskConfig = await loadMaskConfig(options.maskConfigPath);
  const thresholds = resolveThresholds(options, maskConfig);
  const rows = await loadSnapshotMatrix(options.matrixPath);
  const selectedRows = selectSnapshotRows(rows, {
    host: options.host,
    theme: options.theme,
    page: options.page,
    state: options.state,
    statuses: options.statuses,
    limit: options.limit,
  });
  if (selectedRows.length === 0) {
    throw new Error(
      `No snapshot rows matched filters. statuses=${(options.statuses ?? []).join(",") || "<any>"}`,
    );
  }

  const failures = [];
  const comparisons = [];
  for (const row of selectedRows) {
    const baselinePath = resolveSnapshotFilePath(options.baselineRoot, row.snapshotPath);
    const actualPath = resolveSnapshotFilePath(options.actualRoot, row.snapshotPath);
    let baselineBuffer;
    let actualBuffer;
    try {
      [baselineBuffer, actualBuffer] = await Promise.all([readFile(baselinePath), readFile(actualPath)]);
    } catch (error) {
      const reason = `Missing snapshot file for ${label(row)}`;
      const detail = error instanceof Error ? error.message : String(error);
      const failure = {
        row,
        pass: false,
        reason: `${reason}: ${detail}`,
      };
      comparisons.push(failure);
      failures.push(failure);
      continue;
    }

    let baselineImage;
    let actualImage;
    try {
      baselineImage = decodePngRgba(baselineBuffer);
      actualImage = decodePngRgba(actualBuffer);
    } catch (error) {
      const failure = {
        row,
        pass: false,
        reason: `Failed to decode PNG for ${label(row)}: ${error instanceof Error ? error.message : String(error)}`,
      };
      comparisons.push(failure);
      failures.push(failure);
      continue;
    }

    let rects = [];
    if (baselineImage.width === actualImage.width && baselineImage.height === actualImage.height) {
      rects = resolveMaskRects(row, baselineImage.width, baselineImage.height, maskConfig);
    }
    const mask = buildMask(baselineImage.width, baselineImage.height, rects);
    const rowThresholds = resolveThresholdsForRow(thresholds, row);
    let diff;
    try {
      diff = compareImagePixels(baselineImage, actualImage, {
        channelTolerance: rowThresholds.channelTolerance,
        mask,
      });
    } catch (error) {
      const failure = {
        row,
        pass: false,
        reason: `Comparison failed for ${label(row)}: ${error instanceof Error ? error.message : String(error)}`,
      };
      comparisons.push(failure);
      failures.push(failure);
      continue;
    }

    const pass = diff.diffPixels <= rowThresholds.maxDiffPixels && diff.diffRatio <= rowThresholds.maxDiffRatio;
    const result = {
      row,
      pass,
      diffPixels: diff.diffPixels,
      diffRatio: diff.diffRatio,
      comparedPixels: diff.comparedPixels,
      maskedPixels: diff.maskedPixels,
      maskRects: rects.length,
      thresholds: rowThresholds,
      baselinePath,
      actualPath,
      diffPath: null,
      reason: pass
        ? "ok"
        : `diffPixels=${diff.diffPixels}, diffRatio=${diff.diffRatio.toFixed(6)} exceeded thresholds`,
    };

    if (options.writeDiff && options.diffRoot) {
      const relativePath = row.snapshotPath.replace(/\.png$/iu, ".diff.png");
      const diffPath = resolveSnapshotFilePath(options.diffRoot, relativePath);
      await mkdir(path.dirname(diffPath), { recursive: true });
      await writeFile(diffPath, encodePngRgba({ width: diff.width, height: diff.height, data: diff.diffImage }));
      result.diffPath = diffPath;
    }

    comparisons.push(result);
    if (!pass) {
      failures.push(result);
    }
  }

  const missingFailures = failures.filter((entry) => String(entry.reason).startsWith("Missing snapshot file"));
  const hardFailures = options.failOnMissing ? failures : failures.filter((entry) => !missingFailures.includes(entry));
  const artifactReadyCount = comparisons.filter((entry) => hasComparedPixels(entry)).length;
  const targetCount = selectedRows.length;
  const coverageRatio = artifactReadyCount / Math.max(1, targetCount);
  const coverageByStatus = buildCoverageRows(selectedRows, comparisons, (row) => String(row.status).toLowerCase());
  const coverageByHost = buildCoverageRows(selectedRows, comparisons, (row) => String(row.host).toLowerCase());

  const summary = {
    matrixPath: options.matrixPath,
    baselineRoot: options.baselineRoot,
    actualRoot: options.actualRoot,
    targetCount,
    comparedCount: comparisons.length,
    artifactReadyCount,
    coverageRatio,
    coverageByStatus,
    coverageByHost,
    failedCount: hardFailures.length,
    missingCount: missingFailures.length,
    statuses: options.statuses ?? [],
    pass: hardFailures.length === 0,
    thresholds,
    results: comparisons,
  };

  if (options.reportPath) {
    await mkdir(path.dirname(options.reportPath), { recursive: true });
    await writeFile(options.reportPath, `${JSON.stringify(summary, null, 2)}\n`, "utf8");
  }

  return summary;
}

async function runCli() {
  const options = parseArgs(process.argv.slice(2));
  const summary = await compareSnapshots(options);

  if (!options.quiet) {
    console.log(`[visual:compare] matrix: ${summary.matrixPath}`);
    console.log(`[visual:compare] target: ${summary.targetCount}`);
    console.log(`[visual:compare] compared: ${summary.comparedCount}`);
    console.log(`[visual:compare] artifact-ready: ${summary.artifactReadyCount}`);
    console.log(`[visual:compare] coverage: ${(summary.coverageRatio * 100).toFixed(2)}%`);
    console.log(`[visual:compare] failed: ${summary.failedCount}`);
    console.log(`[visual:compare] missing: ${summary.missingCount}`);
    for (const entry of summary.coverageByStatus) {
      console.log(
        `[visual:compare] status:${entry.key} ${entry.comparedCount}/${entry.targetCount} (${(entry.coverageRatio * 100).toFixed(2)}%)`,
      );
    }
    for (const entry of summary.coverageByHost) {
      console.log(
        `[visual:compare] host:${entry.key} ${entry.comparedCount}/${entry.targetCount} (${(entry.coverageRatio * 100).toFixed(2)}%)`,
      );
    }
    const failedRows = summary.results.filter((result) => !result.pass).slice(0, 10);
    for (const result of failedRows) {
      console.log(`[visual:compare] fail: ${label(result.row)} -> ${result.reason}`);
    }
  }

  if (!summary.pass) {
    process.exitCode = 1;
  }
}

const isCli =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isCli) {
  runCli().catch((error) => {
    console.error(`[visual:compare] ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  });
}
