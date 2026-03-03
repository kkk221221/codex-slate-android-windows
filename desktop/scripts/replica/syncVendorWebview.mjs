import crypto from "node:crypto";
import path from "node:path";
import { cp, mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const DESKTOP_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const DEFAULT_SOURCE = "D:/github/codex/codex_extracted_source/source/webview";
const VENDOR_ROOT = path.resolve(DESKTOP_ROOT, "vendor", "original-webview");
const MANIFEST_PATH = path.resolve(DESKTOP_ROOT, "vendor", "manifest.lock.json");

function parseArgs(argv) {
  const options = {
    source: process.env.CODEX_ORIGINAL_WEBVIEW_SRC
      ? path.resolve(process.env.CODEX_ORIGINAL_WEBVIEW_SRC)
      : path.resolve(DEFAULT_SOURCE),
  };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--source") {
      options.source = path.resolve(argv[i + 1]);
      i += 1;
      continue;
    }
    throw new Error(`Unknown argument: ${token}`);
  }
  return options;
}

async function walkFiles(rootDir, currentDir = rootDir, bucket = []) {
  const entries = await readdir(currentDir, { withFileTypes: true });
  for (const entry of entries) {
    const absolutePath = path.resolve(currentDir, entry.name);
    if (entry.isDirectory()) {
      await walkFiles(rootDir, absolutePath, bucket);
      continue;
    }
    if (!entry.isFile()) {
      continue;
    }
    const rel = path.relative(rootDir, absolutePath).replaceAll("\\", "/");
    bucket.push(rel);
  }
  return bucket;
}

async function sha256(filePath) {
  const buffer = await readFile(filePath);
  return crypto.createHash("sha256").update(buffer).digest("hex").toUpperCase();
}

async function createManifest(sourcePath) {
  const files = (await walkFiles(VENDOR_ROOT)).sort((left, right) => left.localeCompare(right));
  const entries = [];
  for (const relativePath of files) {
    const absolutePath = path.resolve(VENDOR_ROOT, relativePath);
    const metadata = await stat(absolutePath);
    entries.push({
      path: relativePath,
      size: metadata.size,
      sha256: await sha256(absolutePath),
    });
  }
  return {
    schemaVersion: 1,
    source: sourcePath.replaceAll("\\", "/"),
    generatedAt: new Date().toISOString(),
    fileCount: entries.length,
    entries,
  };
}

async function runCli() {
  const options = parseArgs(process.argv.slice(2));
  await mkdir(path.dirname(VENDOR_ROOT), { recursive: true });
  await cp(options.source, VENDOR_ROOT, { recursive: true, force: true });
  const manifest = await createManifest(options.source);
  await writeFile(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  console.log(`[vendor:sync] source: ${options.source}`);
  console.log(`[vendor:sync] target: ${VENDOR_ROOT}`);
  console.log(`[vendor:sync] fileCount: ${manifest.fileCount}`);
  console.log(`[vendor:sync] manifest: ${MANIFEST_PATH}`);
}

runCli().catch((error) => {
  console.error(`[vendor:sync] ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
