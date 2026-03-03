import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const desktopRoot = path.resolve(currentDir, "../..");
const uiRoot = path.resolve(desktopRoot, "src/renderer/src/ui");
const tokenRoot = path.resolve(uiRoot, "tokens");

const primitiveUsagePattern = /var\(\s*--primitive-[^)]+\)/g;

if (!fs.existsSync(uiRoot)) {
  console.log("[check:tokens] ui/ style layer not present; legacy renderer CSS check skipped.");
  process.exit(0);
}

function isCssFile(filePath) {
  return filePath.endsWith(".css");
}

function walkCssFiles(dirPath) {
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const absolutePath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      files.push(...walkCssFiles(absolutePath));
      continue;
    }
    if (entry.isFile() && isCssFile(absolutePath)) {
      files.push(absolutePath);
    }
  }
  return files;
}

function findViolations(cssText) {
  const lines = cssText.split(/\r?\n/u);
  const violations = [];
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (primitiveUsagePattern.test(line)) {
      violations.push({
        line: index + 1,
        source: line.trim(),
      });
    }
    primitiveUsagePattern.lastIndex = 0;
  }
  return violations;
}

const files = walkCssFiles(uiRoot).filter((filePath) => !filePath.startsWith(tokenRoot));
const violations = [];

for (const filePath of files) {
  const content = fs.readFileSync(filePath, "utf8");
  const found = findViolations(content);
  if (found.length === 0) {
    continue;
  }
  violations.push({
    filePath,
    entries: found,
  });
}

if (violations.length > 0) {
  console.error("[check:tokens] Found direct primitive token usage outside token layer:");
  for (const violation of violations) {
    const relativePath = path.relative(desktopRoot, violation.filePath).replaceAll("\\", "/");
    for (const entry of violation.entries) {
      console.error(`- ${relativePath}:${entry.line} -> ${entry.source}`);
    }
  }
  process.exit(1);
}

console.log("[check:tokens] No direct primitive token usage found outside ui/tokens.");
