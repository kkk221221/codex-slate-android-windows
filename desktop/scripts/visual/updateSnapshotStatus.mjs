import path from "node:path";
import { access, readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { resolveSnapshotFilePath } from "./snapshotMatrix.mjs";

function parseCsvLine(line) {
  const cells = [];
  let cursor = "";
  let inQuotes = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (char === "\"") {
      const next = line[index + 1];
      if (inQuotes && next === "\"") {
        cursor += "\"";
        index += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (!inQuotes && char === ",") {
      cells.push(cursor);
      cursor = "";
      continue;
    }
    cursor += char;
  }
  cells.push(cursor);
  return cells;
}

function toCsvLine(cells) {
  return cells
    .map((cell) => {
      const text = String(cell ?? "");
      if (text.includes(",") || text.includes("\"") || text.includes("\n")) {
        return `"${text.replace(/"/g, "\"\"")}"`;
      }
      return text;
    })
    .join(",");
}

function parseArgs(argv) {
  const options = {
    matrixPath: path.resolve("..", "baseline", "visual-regression", "snapshot-matrix.csv"),
    baselineRoot: path.resolve("..", "baseline", "visual-regression"),
    host: undefined,
    theme: undefined,
    page: undefined,
    state: undefined,
    fromStatuses: ["pending", "captured"],
    toStatus: "approved",
    requireFile: true,
    limit: 0,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (token === "--") {
      continue;
    }
    if (token === "--matrix") {
      options.matrixPath = path.resolve(argv[index + 1]);
      index += 1;
      continue;
    }
    if (token === "--baseline-root") {
      options.baselineRoot = path.resolve(argv[index + 1]);
      index += 1;
      continue;
    }
    if (token === "--host") {
      options.host = argv[index + 1];
      index += 1;
      continue;
    }
    if (token === "--theme") {
      options.theme = argv[index + 1];
      index += 1;
      continue;
    }
    if (token === "--page") {
      options.page = argv[index + 1];
      index += 1;
      continue;
    }
    if (token === "--state") {
      options.state = argv[index + 1];
      index += 1;
      continue;
    }
    if (token === "--from-statuses") {
      options.fromStatuses = argv[index + 1]
        .split(",")
        .map((value) => value.trim().toLowerCase())
        .filter(Boolean);
      index += 1;
      continue;
    }
    if (token === "--to-status") {
      options.toStatus = String(argv[index + 1]).trim().toLowerCase();
      index += 1;
      continue;
    }
    if (token === "--limit") {
      options.limit = Number(argv[index + 1]);
      index += 1;
      continue;
    }
    if (token === "--no-require-file") {
      options.requireFile = false;
      continue;
    }
    throw new Error(`Unknown argument: ${token}`);
  }

  return options;
}

function matchesFilter(entry, filters) {
  if (filters.host && entry.host.toLowerCase() !== filters.host.toLowerCase()) {
    return false;
  }
  if (filters.theme && entry.theme.toLowerCase() !== filters.theme.toLowerCase()) {
    return false;
  }
  if (filters.page && entry.page.toLowerCase() !== filters.page.toLowerCase()) {
    return false;
  }
  if (filters.state && entry.state.toLowerCase() !== filters.state.toLowerCase()) {
    return false;
  }
  return true;
}

async function fileExists(filePath) {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

export async function updateSnapshotStatus(options) {
  const raw = await readFile(options.matrixPath, "utf8");
  const lines = raw.split(/\r?\n/u);
  if (lines.length === 0) {
    throw new Error(`Matrix is empty: ${options.matrixPath}`);
  }
  const headers = parseCsvLine(lines[0].replace(/^\uFEFF/u, ""));
  const statusColumn = headers.indexOf("status");
  const hostColumn = headers.indexOf("host");
  const themeColumn = headers.indexOf("theme");
  const pageColumn = headers.indexOf("page");
  const stateColumn = headers.indexOf("state");
  const snapshotPathColumn = headers.indexOf("snapshot_path");
  if (
    statusColumn < 0 ||
    hostColumn < 0 ||
    themeColumn < 0 ||
    pageColumn < 0 ||
    stateColumn < 0 ||
    snapshotPathColumn < 0
  ) {
    throw new Error("Matrix must contain host/theme/page/state/snapshot_path/status columns.");
  }

  const fromStatuses = new Set(options.fromStatuses.map((value) => value.toLowerCase()));
  let updates = 0;
  let seen = 0;
  const limit = Number(options.limit ?? 0);
  for (let lineIndex = 1; lineIndex < lines.length; lineIndex += 1) {
    const line = lines[lineIndex];
    if (!line || line.trim().length === 0) {
      continue;
    }
    const cells = parseCsvLine(line);
    const entry = {
      host: cells[hostColumn] ?? "",
      theme: cells[themeColumn] ?? "",
      page: cells[pageColumn] ?? "",
      state: cells[stateColumn] ?? "",
      snapshotPath: cells[snapshotPathColumn] ?? "",
      status: String(cells[statusColumn] ?? "").toLowerCase(),
    };
    if (!matchesFilter(entry, options)) {
      continue;
    }
    if (!fromStatuses.has(entry.status)) {
      continue;
    }
    if (limit > 0 && seen >= limit) {
      continue;
    }
    const absoluteSnapshotPath = resolveSnapshotFilePath(options.baselineRoot, entry.snapshotPath);
    if (options.requireFile) {
      const exists = await fileExists(absoluteSnapshotPath);
      if (!exists) {
        continue;
      }
    }
    cells[statusColumn] = options.toStatus;
    lines[lineIndex] = toCsvLine(cells);
    updates += 1;
    seen += 1;
  }

  await writeFile(options.matrixPath, `${lines.join("\n").replace(/\n*$/u, "")}\n`, "utf8");
  return { updated: updates, matrixPath: options.matrixPath, toStatus: options.toStatus };
}

async function runCli() {
  const options = parseArgs(process.argv.slice(2));
  const summary = await updateSnapshotStatus(options);
  console.log(
    `[visual:status] updated ${summary.updated} row(s) to "${summary.toStatus}" in ${summary.matrixPath}`,
  );
}

const isCli = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isCli) {
  runCli().catch((error) => {
    console.error(`[visual:status] ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  });
}
