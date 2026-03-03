import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const desktopRoot = path.resolve(currentDir, "../..");
const repoRoot = path.resolve(desktopRoot, "..");

const TASKLIST_RELATIVE_PATH = "baseline/matrices/frontend-replication-tasklist.csv";
const REMAINING_RELATIVE_PATH = "baseline/matrices/frontend-replication-remaining-execution.csv";
const PATH_COLUMNS = ["baseline_refs", "input_paths", "output_paths"];

function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === "\"") {
        if (text[i + 1] === "\"") {
          cell += "\"";
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === "\"") {
      inQuotes = true;
      continue;
    }
    if (ch === ",") {
      row.push(cell);
      cell = "";
      continue;
    }
    if (ch === "\r") {
      continue;
    }
    if (ch === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      continue;
    }
    cell += ch;
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows;
}

function parseCsvFile(absolutePath) {
  const content = fs.readFileSync(absolutePath, "utf8").replace(/^\uFEFF/u, "");
  const rows = parseCsv(content);
  if (rows.length === 0) {
    throw new Error(`CSV is empty: ${absolutePath}`);
  }
  const headers = rows[0];
  const entries = rows.slice(1).filter((row) => row.some((cell) => cell.trim() !== ""));
  return { headers, entries };
}

function findColumnIndex(headers, name) {
  return headers.findIndex((header) => header.trim() === name);
}

function toPosixPath(filePath) {
  return filePath.replaceAll("\\", "/");
}

function isGlobToken(token) {
  return /[*?[\]{}]/u.test(token);
}

function normalizeRawToken(rawToken, previousResolved) {
  const trimmed = rawToken.trim();
  if (!trimmed) {
    return null;
  }

  if (trimmed.startsWith("*.") && previousResolved) {
    const basePart = previousResolved.split(/[*?[\]{}]/u)[0];
    const baseDir = basePart.endsWith("/") ? basePart : path.posix.dirname(basePart);
    return `${baseDir}/${trimmed}`;
  }

  return trimmed.replaceAll("\\", "/");
}

function validatePathToken(token, sourceLabel, violations, strictExists) {
  if (/^[A-Za-z]:\//u.test(token)) {
    violations.push(`[csv-path] ${sourceLabel} uses absolute Windows path: ${token}`);
    return;
  }
  if (token.startsWith("/")) {
    violations.push(`[csv-path] ${sourceLabel} should be repo-relative (remove leading /): ${token}`);
    return;
  }
  if (token.includes("\\")) {
    violations.push(`[csv-path] ${sourceLabel} should use '/' separators: ${token}`);
    return;
  }

  if (isGlobToken(token)) {
    const staticPrefix = token.split(/[*?[\]{}]/u)[0].replace(/\/+$/u, "");
    if (!staticPrefix) {
      violations.push(`[csv-path] ${sourceLabel} glob has no resolvable prefix: ${token}`);
      return;
    }
    if (strictExists) {
      const prefixPath = path.resolve(repoRoot, staticPrefix);
      if (!fs.existsSync(prefixPath)) {
        violations.push(`[csv-path] ${sourceLabel} glob prefix does not exist: ${token}`);
      }
    }
    return;
  }

  if (strictExists) {
    const resolved = path.resolve(repoRoot, token);
    if (!fs.existsSync(resolved)) {
      violations.push(`[csv-path] ${sourceLabel} path does not exist: ${token}`);
    }
  }
}

function collectTaskIds(entries, headers) {
  const taskIdIndex = findColumnIndex(headers, "task_id");
  if (taskIdIndex < 0) {
    return new Set();
  }
  return new Set(entries.map((row) => row[taskIdIndex]?.trim()).filter(Boolean));
}

function main() {
  const violations = [];
  const strictExists = process.env.CSV_PATH_AUDIT_STRICT_EXISTS !== "0";

  const tasklistPath = path.resolve(repoRoot, TASKLIST_RELATIVE_PATH);
  const remainingPath = path.resolve(repoRoot, REMAINING_RELATIVE_PATH);

  const tasklistCsv = parseCsvFile(tasklistPath);
  const remainingCsv = parseCsvFile(remainingPath);

  for (const columnName of PATH_COLUMNS) {
    const columnIndex = findColumnIndex(tasklistCsv.headers, columnName);
    if (columnIndex < 0) {
      violations.push(`[csv-path] missing required column in tasklist: ${columnName}`);
      continue;
    }

    for (let rowIndex = 0; rowIndex < tasklistCsv.entries.length; rowIndex += 1) {
      const row = tasklistCsv.entries[rowIndex];
      const rowNumber = rowIndex + 2;
      const rawCell = row[columnIndex] ?? "";
      const parts = rawCell
        .split(";")
        .map((item) => item.trim())
        .filter(Boolean);

      let previousResolved = null;
      for (const part of parts) {
        const normalized = normalizeRawToken(part, previousResolved);
        if (!normalized) {
          continue;
        }
        const sourceLabel = `${TASKLIST_RELATIVE_PATH}:${rowNumber}:${columnName}`;
        validatePathToken(normalized, sourceLabel, violations, strictExists);
        previousResolved = normalized;
      }
    }
  }

  const taskIds = collectTaskIds(tasklistCsv.entries, tasklistCsv.headers);
  const remainingTaskIds = collectTaskIds(remainingCsv.entries, remainingCsv.headers);

  for (const taskId of remainingTaskIds) {
    if (!taskIds.has(taskId)) {
      violations.push(
        `[csv-path] ${REMAINING_RELATIVE_PATH} task_id not found in tasklist: ${taskId}`,
      );
    }
  }

  if (violations.length > 0) {
    console.error("[check:csv-paths] CSV path audit failed:");
    for (const violation of violations) {
      console.error(`- ${violation}`);
    }
    process.exit(1);
  }

  console.log(
    `[check:csv-paths] Passed tasklist/remaining CSV path audit (${toPosixPath(
      path.relative(repoRoot, tasklistPath),
    )}, ${toPosixPath(path.relative(repoRoot, remainingPath))})${strictExists ? " [strict exists]" : ""}.`,
  );
}

main();
