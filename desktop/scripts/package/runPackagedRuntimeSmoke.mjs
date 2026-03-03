import path from "node:path";
import { readdir, stat } from "node:fs/promises";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const DESKTOP_ROOT = path.resolve(THIS_DIR, "..", "..");
const DIST_ROOT = path.resolve(DESKTOP_ROOT, "..", "artifacts", "desktop");

async function pathExists(candidatePath) {
  try {
    await stat(candidatePath);
    return true;
  } catch {
    return false;
  }
}

async function findWindowsExecutable() {
  const base = path.resolve(DIST_ROOT, "win-unpacked");
  if (!(await pathExists(base))) {
    return null;
  }
  const entries = await readdir(base, { withFileTypes: true });
  const executable = entries.find((entry) => entry.isFile() && entry.name.toLowerCase().endsWith(".exe"));
  return executable ? path.join(base, executable.name) : null;
}

async function findLinuxExecutable() {
  const base = path.resolve(DIST_ROOT, "linux-unpacked");
  if (!(await pathExists(base))) {
    return null;
  }
  const entries = await readdir(base, { withFileTypes: true });
  const executable = entries.find((entry) => entry.isFile() && !entry.name.endsWith(".so"));
  return executable ? path.join(base, executable.name) : null;
}

async function findMacExecutable() {
  const base = path.resolve(DIST_ROOT, "mac");
  if (!(await pathExists(base))) {
    return null;
  }
  const entries = await readdir(base, { withFileTypes: true });
  const appBundle = entries.find((entry) => entry.isDirectory() && entry.name.endsWith(".app"));
  if (!appBundle) {
    return null;
  }
  const macOsDir = path.join(base, appBundle.name, "Contents", "MacOS");
  if (!(await pathExists(macOsDir))) {
    return null;
  }
  const binEntries = await readdir(macOsDir, { withFileTypes: true });
  const executable = binEntries.find((entry) => entry.isFile());
  return executable ? path.join(macOsDir, executable.name) : null;
}

async function resolveExecutableForCurrentPlatform() {
  if (process.platform === "win32") {
    return findWindowsExecutable();
  }
  if (process.platform === "darwin") {
    return findMacExecutable();
  }
  return findLinuxExecutable();
}

function runExecutableVersion(executablePath) {
  return new Promise((resolve, reject) => {
    const child = spawn(executablePath, ["--version"], {
      cwd: path.dirname(executablePath),
      env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" },
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    const stdout = [];
    const stderr = [];
    const timeout = setTimeout(() => {
      child.kill("SIGTERM");
      reject(new Error(`Runtime smoke timed out for ${executablePath}`));
    }, 30_000);

    child.stdout.on("data", (chunk) => stdout.push(String(chunk)));
    child.stderr.on("data", (chunk) => stderr.push(String(chunk)));
    child.on("error", (error) => {
      clearTimeout(timeout);
      reject(error);
    });
    child.on("exit", (code) => {
      clearTimeout(timeout);
      if (code !== 0) {
        reject(
          new Error(
            `Runtime smoke failed for ${executablePath} with exit=${code}. stderr=${stderr.join("").trim()}`,
          ),
        );
        return;
      }
      resolve({
        stdout: stdout.join("").trim(),
        stderr: stderr.join("").trim(),
      });
    });
  });
}

async function main() {
  const executablePath = await resolveExecutableForCurrentPlatform();
  if (!executablePath) {
    throw new Error(`Unable to locate unpacked executable under ${DIST_ROOT} for platform ${process.platform}.`);
  }
  const result = await runExecutableVersion(executablePath);
  console.log(`[package:runtime-smoke] executable: ${executablePath}`);
  console.log(`[package:runtime-smoke] stdout: ${result.stdout || "<empty>"}`);
  if (result.stderr) {
    console.log(`[package:runtime-smoke] stderr: ${result.stderr}`);
  }
}

main().catch((error) => {
  console.error(`[package:runtime-smoke] ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
