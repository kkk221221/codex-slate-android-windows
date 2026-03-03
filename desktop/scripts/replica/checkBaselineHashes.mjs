import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const desktopRoot = path.resolve(currentDir, "../..");
const repoRoot = path.resolve(desktopRoot, "..");
const freezeDocPath = path.resolve(repoRoot, "baseline/m0/m0-scope-freeze.md");

function toRepoPath(filePath) {
  return path.relative(repoRoot, filePath).replaceAll("\\", "/");
}

function readUtf8(filePath) {
  return fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/u, "");
}

function extractSection(markdown, startHeading, endHeading) {
  const start = markdown.indexOf(startHeading);
  if (start === -1) {
    return null;
  }
  const fromStart = markdown.slice(start);
  if (endHeading === null) {
    return fromStart;
  }
  const endOffset = fromStart.indexOf(endHeading);
  return endOffset === -1 ? fromStart : fromStart.slice(0, endOffset);
}

function parseSourcePaths(sectionText) {
  const sources = [];
  const pattern = /-\s+`([^`]+)`/gu;
  let match = pattern.exec(sectionText);
  while (match !== null) {
    const sourcePath = match[1].trim();
    if (sourcePath.length > 0) {
      sources.push(sourcePath);
    }
    match = pattern.exec(sectionText);
  }
  return sources;
}

function parseHashEntries(sectionText) {
  const entries = [];
  const pairPattern = /-\s+`([^`]+)`\s*:\s*(?:\r?\n\s*)?`([A-Fa-f0-9]{64})`/gu;
  let match = pairPattern.exec(sectionText);
  while (match !== null) {
    entries.push({
      rawPath: match[1].trim(),
      expectedHash: match[2].toUpperCase(),
    });
    match = pairPattern.exec(sectionText);
  }
  return entries;
}

function unique(items) {
  return [...new Set(items)];
}

function candidateRootsFromSources(sourcePaths) {
  const roots = [];
  for (const sourcePath of sourcePaths) {
    const normalized = path.normalize(sourcePath);
    roots.push(normalized);
    roots.push(path.dirname(normalized));
    roots.push(path.dirname(path.dirname(normalized)));
  }
  return unique(roots);
}

function resolveTargetPath(rawPath, sourceRoots) {
  const normalizedRawPath = rawPath.replaceAll("\\", "/");
  const directCandidate = path.normalize(normalizedRawPath);
  if (path.isAbsolute(directCandidate) && fs.existsSync(directCandidate)) {
    return directCandidate;
  }

  for (const root of sourceRoots) {
    const candidate = path.resolve(root, normalizedRawPath);
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  if (path.isAbsolute(directCandidate)) {
    return directCandidate;
  }
  return null;
}

function sha256Hex(filePath) {
  const fileBuffer = fs.readFileSync(filePath);
  return crypto.createHash("sha256").update(fileBuffer).digest("hex").toUpperCase();
}

const errors = [];
if (!fs.existsSync(freezeDocPath)) {
  console.error(`[check:baseline-hashes] Missing file: ${toRepoPath(freezeDocPath)}`);
  process.exit(1);
}

const freezeDoc = readUtf8(freezeDocPath);
const sourceSection = extractSection(freezeDoc, "### 2.1", "### 2.2");
const hashSection = extractSection(freezeDoc, "### 2.2", "### 2.3");

if (sourceSection === null) {
  errors.push('Cannot find "### 2.1" section in baseline/m0/m0-scope-freeze.md');
}
if (hashSection === null) {
  errors.push('Cannot find "### 2.2" section in baseline/m0/m0-scope-freeze.md');
}

const sourcePaths = sourceSection === null ? [] : parseSourcePaths(sourceSection);
const hashEntries = hashSection === null ? [] : parseHashEntries(hashSection);

if (sourcePaths.length === 0) {
  errors.push("No source paths found in section 2.1.");
}
if (hashEntries.length === 0) {
  errors.push("No SHA256 entries found in section 2.2.");
}

const sourceRoots = candidateRootsFromSources(sourcePaths);
const verified = [];

for (const entry of hashEntries) {
  const resolvedPath = resolveTargetPath(entry.rawPath, sourceRoots);
  if (resolvedPath === null) {
    errors.push(`Cannot resolve file for hash entry: ${entry.rawPath}`);
    continue;
  }
  if (!fs.existsSync(resolvedPath)) {
    errors.push(`Source file not found: ${entry.rawPath} -> ${resolvedPath}`);
    continue;
  }

  const actualHash = sha256Hex(resolvedPath);
  if (actualHash !== entry.expectedHash) {
    errors.push(
      `SHA256 mismatch for ${entry.rawPath}: expected=${entry.expectedHash}, actual=${actualHash}, file=${resolvedPath}`,
    );
    continue;
  }

  verified.push({
    rawPath: entry.rawPath,
    resolvedPath,
    hash: actualHash,
  });
}

if (errors.length > 0) {
  console.error("[check:baseline-hashes] Baseline hash verification failed.");
  for (const error of errors) {
    console.error(`- ${error}`);
  }
  process.exit(1);
}

console.log("[check:baseline-hashes] Passed.");
console.log(
  `[check:baseline-hashes] Summary: verified=${verified.length}, sourceRoots=${sourceRoots.length}, doc=${toRepoPath(freezeDocPath)}`,
);
for (const item of verified) {
  console.log(`- ${item.rawPath} :: ${item.hash} :: ${item.resolvedPath}`);
}
