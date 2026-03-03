import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const desktopRoot = path.resolve(currentDir, "../..");
const repoRoot = path.resolve(desktopRoot, "..");
const buildBackendDir = path.resolve(desktopRoot, "build-resources/backend");

function parseArgs(argv) {
  const args = {
    allowPlaceholder: false,
    targetPlatform: process.platform,
    targetArch: process.arch,
    sourceOverride: process.env.CODEX_BACKEND_BINARY?.trim() || null,
  };

  for (const arg of argv) {
    if (arg === "--allow-placeholder") {
      args.allowPlaceholder = true;
      continue;
    }
    if (arg.startsWith("--target-platform=")) {
      args.targetPlatform = arg.slice("--target-platform=".length).trim() || args.targetPlatform;
      continue;
    }
    if (arg.startsWith("--target-arch=")) {
      args.targetArch = arg.slice("--target-arch=".length).trim() || args.targetArch;
      continue;
    }
    if (arg.startsWith("--source=")) {
      args.sourceOverride = arg.slice("--source=".length).trim() || null;
      continue;
    }
  }

  return args;
}

function toPosixPath(filePath) {
  return filePath.replaceAll("\\", "/");
}

function resolveExecutableName(platform) {
  return platform === "win32" ? "codex.exe" : "codex";
}

function resolveCandidateSources(platform, arch, executableName, sourceOverride) {
  const candidates = [];
  if (sourceOverride) {
    candidates.push(path.resolve(sourceOverride));
  }

  candidates.push(path.resolve(repoRoot, "artifacts/bin", platform, arch, executableName));
  candidates.push(path.resolve(repoRoot, "artifacts/bin", platform, executableName));
  candidates.push(path.resolve(repoRoot, "artifacts/bin", executableName));
  candidates.push(path.resolve(repoRoot, "core/target/release", executableName));
  candidates.push(path.resolve(repoRoot, "core/target/debug", executableName));

  return [...new Set(candidates)];
}

function findFirstExistingFile(candidates) {
  for (const candidate of candidates) {
    try {
      const stat = fs.statSync(candidate);
      if (stat.isFile()) {
        return candidate;
      }
    } catch {
      // Ignore missing candidate files.
    }
  }
  return null;
}

function writePlaceholderBinary(targetFile, platform) {
  if (platform === "win32") {
    fs.writeFileSync(
      targetFile,
      [
        "This is a CI placeholder backend binary for packaging smoke checks.",
        "Provide a real codex.exe before shipping artifacts.",
        "",
      ].join("\r\n"),
      "utf8",
    );
    return;
  }

  fs.writeFileSync(
    targetFile,
    "#!/usr/bin/env sh\necho \"Placeholder backend binary for smoke package\" >&2\nexit 1\n",
    "utf8",
  );
  fs.chmodSync(targetFile, 0o755);
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const executableName = resolveExecutableName(args.targetPlatform);
  const destinationFile = path.resolve(buildBackendDir, executableName);

  const candidateSources = resolveCandidateSources(
    args.targetPlatform,
    args.targetArch,
    executableName,
    args.sourceOverride,
  );
  const source = findFirstExistingFile(candidateSources);

  fs.mkdirSync(buildBackendDir, { recursive: true });

  if (source) {
    fs.copyFileSync(source, destinationFile);
    if (args.targetPlatform !== "win32") {
      fs.chmodSync(destinationFile, 0o755);
    }
    console.log(
      `[package:prepare-backend] Copied ${toPosixPath(path.relative(repoRoot, source))} -> ${toPosixPath(
        path.relative(repoRoot, destinationFile),
      )}`,
    );
    return;
  }

  if (args.allowPlaceholder) {
    writePlaceholderBinary(destinationFile, args.targetPlatform);
    console.warn(
      `[package:prepare-backend] No backend binary found for ${args.targetPlatform}/${args.targetArch}; wrote placeholder at ${toPosixPath(
        path.relative(repoRoot, destinationFile),
      )}`,
    );
    return;
  }

  const candidateList = candidateSources.map((entry) => `- ${toPosixPath(path.relative(repoRoot, entry))}`).join("\n");
  throw new Error(
    [
      `[package:prepare-backend] Missing backend binary for ${args.targetPlatform}/${args.targetArch}.`,
      "Checked:",
      candidateList,
      "Set CODEX_BACKEND_BINARY or run with --allow-placeholder for smoke packaging.",
    ].join("\n"),
  );
}

main();
