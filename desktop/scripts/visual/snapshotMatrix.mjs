import path from "node:path";
import { readFile } from "node:fs/promises";

const REQUIRED_HEADERS = ["host", "theme", "page", "state", "snapshot_path", "status"];
const KNOWN_STATUSES = new Set(["pending", "captured", "approved"]);

function parseCsvLine(line) {
  const cells = [];
  let cursor = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (char === "\"") {
      const nextChar = line[i + 1];
      if (inQuotes && nextChar === "\"") {
        cursor += "\"";
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (char === "," && !inQuotes) {
      cells.push(cursor);
      cursor = "";
      continue;
    }
    cursor += char;
  }
  cells.push(cursor);

  return cells;
}

function toMatcher(value) {
  if (!value || value === "*") {
    return null;
  }
  return String(value).toLowerCase();
}

function matchesFilter(row, filters) {
  const host = toMatcher(filters.host);
  const theme = toMatcher(filters.theme);
  const page = toMatcher(filters.page);
  const state = toMatcher(filters.state);

  if (host && row.host.toLowerCase() !== host) {
    return false;
  }
  if (theme && row.theme.toLowerCase() !== theme) {
    return false;
  }
  if (page && row.page.toLowerCase() !== page) {
    return false;
  }
  if (state && row.state.toLowerCase() !== state) {
    return false;
  }
  if (Array.isArray(filters.statuses) && filters.statuses.length > 0) {
    const allowed = new Set(filters.statuses.map((value) => String(value).toLowerCase()));
    if (!allowed.has(String(row.status).toLowerCase())) {
      return false;
    }
  }
  return true;
}

export function parseSnapshotMatrixCsv(content) {
  const lines = content
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (lines.length === 0) {
    throw new Error("Snapshot matrix is empty.");
  }

  const headers = parseCsvLine(lines[0]);
  for (const required of REQUIRED_HEADERS) {
    if (!headers.includes(required)) {
      throw new Error(`Snapshot matrix missing required header: ${required}`);
    }
  }

  const rows = [];
  for (let index = 1; index < lines.length; index += 1) {
    const cells = parseCsvLine(lines[index]);
    if (cells.every((cell) => cell.length === 0)) {
      continue;
    }
    const row = {};
    for (let cellIndex = 0; cellIndex < headers.length; cellIndex += 1) {
      row[headers[cellIndex]] = cells[cellIndex] ?? "";
    }

    if (!row.snapshot_path) {
      throw new Error(`Snapshot matrix row ${index + 1} has empty snapshot_path.`);
    }

    rows.push({
      host: String(row.host ?? "").trim(),
      theme: String(row.theme ?? "").trim(),
      page: String(row.page ?? "").trim(),
      state: String(row.state ?? "").trim(),
      snapshotPath: String(row.snapshot_path ?? "").trim(),
      status: String(row.status ?? "pending").trim().toLowerCase() || "pending",
    });
  }

  for (const [index, row] of rows.entries()) {
    if (!KNOWN_STATUSES.has(row.status)) {
      throw new Error(
        `Snapshot matrix row ${index + 2} has unsupported status "${row.status}". Expected one of: pending, captured, approved.`,
      );
    }
  }

  return rows;
}

export async function loadSnapshotMatrix(matrixPath) {
  const raw = await readFile(matrixPath, "utf8");
  return parseSnapshotMatrixCsv(raw);
}

export function selectSnapshotRows(rows, filters = {}) {
  const filtered = rows.filter((row) => matchesFilter(row, filters));
  const limit = Number(filters.limit ?? 0);
  if (!Number.isFinite(limit) || limit <= 0) {
    return filtered;
  }
  return filtered.slice(0, Math.trunc(limit));
}

export function resolveSnapshotFilePath(rootDir, snapshotPath) {
  const normalizedRelative = snapshotPath.split("/").join(path.sep);
  const absolutePath = path.resolve(rootDir, normalizedRelative);
  const relativeBack = path.relative(path.resolve(rootDir), absolutePath);
  if (relativeBack.startsWith("..") || path.isAbsolute(relativeBack)) {
    throw new Error(`Snapshot path escapes root directory: ${snapshotPath}`);
  }
  return absolutePath;
}
