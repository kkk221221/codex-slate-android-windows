import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";

const isWin = process.platform === "win32";

function runtimeRoot() {
  return process.env.CODEX_FULL_RUNTIME_DIR ?? resolve(process.cwd(), ".codex-full-runtime");
}

function pidRecordPath() {
  return join(runtimeRoot(), "desktop-main.json");
}

function heartbeatPath() {
  return join(runtimeRoot(), "dev-heartbeat");
}

function readPid() {
  const path = pidRecordPath();
  if (!existsSync(path)) return null;
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8"));
    const pid = parsed?.pid;
    return typeof pid === "number" && Number.isFinite(pid) ? pid : null;
  } catch {
    return null;
  }
}

function isAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function commandLineForPid(pid) {
  if (!pid || !Number.isFinite(pid)) return null;

  if (isWin) {
    const ps = spawnSync(
      "powershell.exe",
      [
        "-NoProfile",
        "-Command",
        `(Get-CimInstance Win32_Process -Filter "ProcessId=${pid}").CommandLine`,
      ],
      { encoding: "utf8" },
    );
    if (ps.status !== 0) return null;
    const out = String(ps.stdout ?? "").trim();
    return out.length ? out : null;
  }

  const ps = spawnSync("ps", ["-p", String(pid), "-o", "command="], { encoding: "utf8" });
  if (ps.status !== 0) return null;
  const out = String(ps.stdout ?? "").trim();
  return out.length ? out : null;
}

function isOurElectronProcess(pid) {
  const cmd = commandLineForPid(pid);
  if (!cmd) return false;
  const cwd = process.cwd();
  const expectedMainEntry = join(cwd, "dist", "main", "index.js");
  const expectedAppPath = `--app-path="${cwd}"`;
  return (
    cmd.toLowerCase().includes("electron") &&
    (cmd.includes(expectedMainEntry) || cmd.includes(expectedAppPath) || /electron(?:\.exe)?\s+\.$/i.test(cmd))
  );
}

function killTree(pid) {
  if (!pid || !Number.isFinite(pid)) return;
  if (!isAlive(pid)) return;

  if (isWin) {
    spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"], { stdio: "inherit" });
    return;
  }

  try {
    process.kill(pid, "SIGTERM");
  } catch {
    // ignore
  }
}

async function waitForExit(pid, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (!isAlive(pid)) {
      return true;
    }
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 100));
  }
  return !isAlive(pid);
}

function clearRuntimeMarkers() {
  for (const path of [pidRecordPath(), heartbeatPath()]) {
    try {
      rmSync(path, { force: true });
    } catch {
      // ignore
    }
  }
}

const pid = readPid();
if (!pid) {
  console.log("[dev:kill] no pid record found");
  clearRuntimeMarkers();
  process.exit(0);
}

if (!isAlive(pid)) {
  console.log(`[dev:kill] pid ${pid} is not running`);
  clearRuntimeMarkers();
  process.exit(0);
}

if (!isOurElectronProcess(pid)) {
  console.log(`[dev:kill] refusing to kill pid ${pid} (command line mismatch)`);
  process.exit(2);
}

console.log(`[dev:kill] killing Electron pid=${pid}`);
killTree(pid);
const exited = await waitForExit(pid, 10_000);
if (!exited) {
  console.error(`[dev:kill] pid ${pid} still alive after timeout`);
  process.exit(1);
}
clearRuntimeMarkers();
