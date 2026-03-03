import path from "node:path";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import {
  loadSnapshotMatrix,
  resolveSnapshotFilePath,
  selectSnapshotRows,
} from "./snapshotMatrix.mjs";
import {
  launchMockDesktop,
  prepareSnapshotState,
} from "./realDesktopHarness.mjs";

function parseArgs(argv) {
  const options = {
    matrixPath: path.resolve("..", "baseline", "visual-regression", "snapshot-matrix.csv"),
    outputRoot: path.resolve("..", "artifacts", "visual-regression", "actual"),
    width: 1280,
    height: 720,
    retryCount: 3,
    limit: 0,
    host: undefined,
    hosts: undefined,
    theme: undefined,
    page: undefined,
    state: undefined,
    statuses: undefined,
    quiet: false,
    reportPath: null,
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
    if (token === "--output-root") {
      options.outputRoot = path.resolve(argv[i + 1]);
      i += 1;
      continue;
    }
    if (token === "--limit") {
      options.limit = Number(argv[i + 1]);
      i += 1;
      continue;
    }
    if (token === "--retry-count") {
      options.retryCount = Number(argv[i + 1]);
      i += 1;
      continue;
    }
    if (token === "--host") {
      options.host = argv[i + 1];
      i += 1;
      continue;
    }
    if (token === "--hosts") {
      options.hosts = argv[i + 1]
        .split(",")
        .map((value) => value.trim().toLowerCase())
        .filter(Boolean);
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
    if (token === "--allow-non-electron-hosts") {
      continue;
    }
    if (token === "--width") {
      options.width = Number(argv[i + 1]);
      i += 1;
      continue;
    }
    if (token === "--height") {
      options.height = Number(argv[i + 1]);
      i += 1;
      continue;
    }
    if (token === "--report") {
      options.reportPath = path.resolve(argv[i + 1]);
      i += 1;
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

function toPrintableEntry(row) {
  return `${row.host}/${row.theme}/${row.page}/${row.state}`;
}

function harnessOptionsForRow(row, options) {
  const normalizedState = String(row.state ?? "default").toLowerCase();
  const snapshotKey = `${row.host}-${row.theme}-${row.page}-${row.state}`
    .replace(/[^a-zA-Z0-9._-]/g, "_");
  const deterministicRoot = path.resolve("..", "artifacts", "visual-harness-temp", snapshotKey);
  return {
    viewport: {
      width: Math.max(320, Math.trunc(options.width)),
      height: Math.max(240, Math.trunc(options.height)),
    },
    initFailFirst: normalizedState === "error",
    initDelayMs: normalizedState === "loading" ? 1_000 : 0,
    saveDelayMs: normalizedState === "saving" ? 1_000 : 0,
    interruptDelayMs: 240,
    fixedTempRoot: deterministicRoot,
    fixedUnixSeconds: 1735689600,
    fixedEpochMs: 1735689600000,
  };
}

function normalizeHostFilters(options) {
  if (Array.isArray(options.hosts) && options.hosts.length > 0) {
    return new Set(options.hosts.map((value) => String(value).toLowerCase()));
  }
  if (options.host) {
    return new Set([String(options.host).toLowerCase()]);
  }
  return null;
}

function applyLimit(rows, limit) {
  const value = Number(limit ?? 0);
  if (!Number.isFinite(value) || value <= 0) {
    return rows;
  }
  return rows.slice(0, Math.trunc(value));
}

function buildHostCoverage(targetRows, generatedRows) {
  const map = new Map();
  for (const row of targetRows) {
    const host = String(row.host).toLowerCase();
    const current = map.get(host) ?? { host, targetCount: 0, generatedCount: 0, coverageRatio: 0 };
    current.targetCount += 1;
    map.set(host, current);
  }
  for (const row of generatedRows) {
    const host = String(row.host).toLowerCase();
    const current = map.get(host) ?? { host, targetCount: 0, generatedCount: 0, coverageRatio: 0 };
    current.generatedCount += 1;
    map.set(host, current);
  }
  return [...map.values()]
    .map((entry) => ({
      ...entry,
      coverageRatio: entry.generatedCount / Math.max(1, entry.targetCount),
    }))
    .sort((left, right) => left.host.localeCompare(right.host));
}

export async function collectSnapshots(options) {
  const rows = await loadSnapshotMatrix(options.matrixPath);
  const hostFilters = normalizeHostFilters(options);
  const filteredRows = selectSnapshotRows(rows, {
    theme: options.theme,
    page: options.page,
    state: options.state,
    statuses: options.statuses,
    limit: 0,
  });
  const matchedRows = hostFilters
    ? filteredRows.filter((row) => hostFilters.has(String(row.host).toLowerCase()))
    : filteredRows;
  const selectedRows = applyLimit(matchedRows, options.limit);

  if (selectedRows.length === 0) {
    const hostHint = hostFilters ? [...hostFilters].join(",") : "<any>";
    throw new Error(
      `No snapshot rows matched collect filters. hosts=${hostHint}, statuses=${(options.statuses ?? []).join(",") || "<any>"}.`,
    );
  }

  const generated = [];
  const failed = [];
  const maxAttempts = Math.max(1, Math.trunc(Number(options.retryCount ?? 3) || 3));
  for (const row of selectedRows) {
    const outputPath = resolveSnapshotFilePath(options.outputRoot, row.snapshotPath);
    await mkdir(path.dirname(outputPath), { recursive: true });
    await rm(outputPath, { force: true }).catch(() => {});

    let captured = false;
    let lastError = null;
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      const harness = await launchMockDesktop(harnessOptionsForRow(row, options));
      try {
        await prepareSnapshotState(harness.page, row);
        await harness.page.screenshot({
          path: outputPath,
          type: "png",
        });
        generated.push({
          ...row,
          outputPath,
          status: "captured",
          attempts: attempt,
        });
        captured = true;
        break;
      } catch (error) {
        lastError = error;
        if (!options.quiet) {
          const detail = error instanceof Error ? error.message : String(error);
          console.warn(
            `[visual:collect] retry ${attempt}/${maxAttempts} failed for ${toPrintableEntry(row)}: ${detail}`,
          );
        }
      } finally {
        await harness.close();
      }
    }

    if (!captured) {
      failed.push({
        ...row,
        outputPath,
        attempts: maxAttempts,
        reason: lastError instanceof Error ? lastError.message : String(lastError),
      });
    }
  }

  const hostCoverage = buildHostCoverage(selectedRows, generated);
  const coverageRatio = generated.length / Math.max(1, selectedRows.length);

  const summary = {
    matrixPath: options.matrixPath,
    outputRoot: options.outputRoot,
    hosts: hostFilters ? [...hostFilters] : null,
    matchedCount: matchedRows.length,
    targetCount: selectedRows.length,
    generatedCount: generated.length,
    failedCount: failed.length,
    coverageRatio,
    hostCoverage,
    width: Math.trunc(options.width),
    height: Math.trunc(options.height),
    retryCount: maxAttempts,
    generated,
    failed,
  };

  if (options.reportPath) {
    await mkdir(path.dirname(options.reportPath), { recursive: true });
    await writeFile(options.reportPath, `${JSON.stringify(summary, null, 2)}\n`, "utf8");
  }

  return summary;
}

async function runCli() {
  const options = parseArgs(process.argv.slice(2));
  const summary = await collectSnapshots(options);
  if (!options.quiet) {
    console.log(`[visual:collect] matrix: ${summary.matrixPath}`);
    console.log(`[visual:collect] output: ${summary.outputRoot}`);
    console.log(`[visual:collect] target: ${summary.targetCount}`);
    console.log(`[visual:collect] generated: ${summary.generatedCount}`);
    console.log(`[visual:collect] failed: ${summary.failedCount}`);
    console.log(`[visual:collect] coverage: ${(summary.coverageRatio * 100).toFixed(2)}%`);
    for (const hostEntry of summary.hostCoverage) {
      console.log(
        `[visual:collect] host:${hostEntry.host} ${hostEntry.generatedCount}/${hostEntry.targetCount} (${(hostEntry.coverageRatio * 100).toFixed(2)}%)`,
      );
    }
    const previewRows = summary.generated.slice(0, 5);
    for (const row of previewRows) {
      console.log(`[visual:collect] sample: ${toPrintableEntry(row)} -> ${row.snapshotPath}`);
    }
    if (summary.generated.length > previewRows.length) {
      console.log(`[visual:collect] ... ${summary.generated.length - previewRows.length} more`);
    }
  }

  if (summary.failedCount > 0 || summary.generatedCount !== summary.targetCount) {
    process.exitCode = 1;
  }
}

const isCli =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isCli) {
  runCli().catch((error) => {
    console.error(`[visual:collect] ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  });
}
