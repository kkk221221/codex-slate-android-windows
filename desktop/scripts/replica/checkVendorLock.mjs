import crypto from "node:crypto";
import path from "node:path";
import { readFile, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const DESKTOP_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const VENDOR_ROOT = path.resolve(DESKTOP_ROOT, "vendor", "original-webview");
const MANIFEST_PATH = path.resolve(DESKTOP_ROOT, "vendor", "manifest.lock.json");

async function sha256(filePath) {
  const buffer = await readFile(filePath);
  return crypto.createHash("sha256").update(buffer).digest("hex").toUpperCase();
}

async function runCli() {
  if (!existsSync(MANIFEST_PATH)) {
    throw new Error(`Missing vendor manifest: ${MANIFEST_PATH}`);
  }
  const manifest = JSON.parse(await readFile(MANIFEST_PATH, "utf8"));
  const entries = Array.isArray(manifest.entries) ? manifest.entries : [];
  if (entries.length === 0) {
    throw new Error("Vendor manifest entries are empty.");
  }
  const errors = [];
  for (const entry of entries) {
    const relativePath = String(entry.path ?? "");
    const expectedHash = String(entry.sha256 ?? "").toUpperCase();
    const expectedSize = Number(entry.size ?? 0);
    const absolutePath = path.resolve(VENDOR_ROOT, relativePath);
    if (!existsSync(absolutePath)) {
      errors.push(`Missing file: ${relativePath}`);
      continue;
    }
    const metadata = await stat(absolutePath);
    if (metadata.size !== expectedSize) {
      errors.push(`Size mismatch: ${relativePath} expected=${expectedSize} actual=${metadata.size}`);
      continue;
    }
    const actualHash = await sha256(absolutePath);
    if (actualHash !== expectedHash) {
      errors.push(`SHA mismatch: ${relativePath} expected=${expectedHash} actual=${actualHash}`);
    }
  }
  if (errors.length > 0) {
    console.error("[check:vendor-lock] FAILED");
    for (const error of errors.slice(0, 20)) {
      console.error(`- ${error}`);
    }
    if (errors.length > 20) {
      console.error(`- ... ${errors.length - 20} more`);
    }
    process.exitCode = 1;
    return;
  }
  console.log("[check:vendor-lock] Passed.");
  console.log(`[check:vendor-lock] fileCount=${entries.length} root=${VENDOR_ROOT}`);
}

runCli().catch((error) => {
  console.error(`[check:vendor-lock] ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
