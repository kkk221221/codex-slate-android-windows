import { resolve } from "node:path";

interface ResolveCodexBinaryOptions {
  cwd: string;
  resourcesPath: string;
  platform: NodeJS.Platform;
  arch: string;
  isPackaged: boolean;
  overridePath?: string | null;
  exists: (candidate: string) => boolean;
}

function resolveExecutableName(platform: NodeJS.Platform): string {
  return platform === "win32" ? "codex.exe" : "codex";
}

export function getCodexBinaryCandidates({
  cwd,
  resourcesPath,
  platform,
  arch,
  isPackaged,
  overridePath,
}: Omit<ResolveCodexBinaryOptions, "exists">): string[] {
  if (overridePath?.trim()) {
    return [resolve(overridePath)];
  }

  const exe = resolveExecutableName(platform);
  const packagedCandidates = [
    resolve(resourcesPath, exe),
    resolve(resourcesPath, "bin", platform, arch, exe),
  ];

  if (isPackaged) {
    return packagedCandidates;
  }

  const devCandidates = [
    resolve(cwd, "..", "artifacts", "bin", platform, arch, exe),
    resolve(cwd, "..", "artifacts", "bin", platform, exe),
    resolve(cwd, "..", "artifacts", "bin", exe),
    resolve(cwd, "..", "core", "target", "release", exe),
    resolve(cwd, "..", "core", "target", "debug", exe),
    // Keep packaging resources as a fallback so dev runtime does not pin the
    // file that package:smoke/package:dir needs to overwrite on Windows.
    resolve(cwd, "build-resources", "backend", exe),
  ];

  return [...packagedCandidates, ...devCandidates];
}

export function resolveCodexBinaryPath(options: ResolveCodexBinaryOptions): string {
  const candidates = getCodexBinaryCandidates(options);

  for (const candidate of candidates) {
    if (options.exists(candidate)) {
      return candidate;
    }
  }

  const exe = resolveExecutableName(options.platform);
  throw new Error(
    `Unable to locate ${exe}. Checked: ${candidates.map((candidate) => `"${candidate}"`).join(", ")}`,
  );
}
