import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const isWin = process.platform === "win32";
const HEARTBEAT_FILENAME = "dev-heartbeat";

function runtimeRoot() {
  return process.env.CODEX_FULL_RUNTIME_DIR ?? resolve(process.cwd(), ".codex-full-runtime");
}

function pidRecordPath() {
  return join(runtimeRoot(), "desktop-main.json");
}

function heartbeatPath() {
  return join(runtimeRoot(), HEARTBEAT_FILENAME);
}

function startHeartbeat() {
  const root = runtimeRoot();
  mkdirSync(root, { recursive: true });

  const path = heartbeatPath();
  const write = () => {
    try {
      writeFileSync(path, String(Date.now()), "utf8");
    } catch {
      // ignore
    }
  };

  write();
  const timer = setInterval(write, 1_000);
  return () => clearInterval(timer);
}

function readPidRecord() {
  const path = pidRecordPath();
  if (!existsSync(path)) return null;
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8"));
    if (!parsed || typeof parsed !== "object") return null;
    const pid = parsed.pid;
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

function killTree(pid) {
  if (!pid || !Number.isFinite(pid)) return;
  if (!isAlive(pid)) return;

  if (isWin) {
    // Best-effort: kill pid + children. Ignore failures (pid may have exited).
    spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"], { stdio: "ignore" });
    return;
  }

  try {
    process.kill(pid, "SIGTERM");
  } catch {
    // ignore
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

  // electron-vite launches Electron with the app entry as an argument.
  // Require the current workspace path to avoid killing unrelated processes on PID reuse.
  const cwd = process.cwd();
  const expectedMainEntry = join(cwd, "dist", "main", "index.js");
  return cmd.includes(cwd) && (cmd.includes(expectedMainEntry) || cmd.toLowerCase().includes("electron"));
}

async function waitForExit(pid, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (!isAlive(pid)) return true;
    await new Promise((r) => setTimeout(r, 100));
  }
  return !isAlive(pid);
}

async function killPreviousElectronIfAny() {
  const prevPid = readPidRecord();
  if (!prevPid) return;
  if (!isAlive(prevPid)) return;
  if (!isOurElectronProcess(prevPid)) return;
  console.log(`[dev-single] killing previous Electron pid=${prevPid}`);
  killTree(prevPid);
  await waitForExit(prevPid, 5_000);
}

await killPreviousElectronIfAny();

const stopHeartbeat = startHeartbeat();

const child = isWin
  ? spawn("cmd.exe", ["/d", "/s", "/c", "pnpm -s exec electron-vite dev"], {
      stdio: "inherit",
      env: process.env,
      cwd: process.cwd(),
    })
  : spawn("pnpm", ["-s", "exec", "electron-vite", "dev"], {
      stdio: "inherit",
      env: process.env,
      cwd: process.cwd(),
      detached: true,
    });

let shuttingDown = false;
async function shutdown(reason) {
  if (shuttingDown) return;
  shuttingDown = true;

  console.log(`[dev-single] shutdown (${reason})`);
  stopHeartbeat();

  // First: kill the electron-vite process tree (which should include Electron).
  if (child.pid && isAlive(child.pid)) {
    if (isWin) {
      spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore" });
    } else {
      try {
        process.kill(-child.pid, "SIGTERM");
      } catch {
        try {
          process.kill(child.pid, "SIGTERM");
        } catch {
          // ignore
        }
      }
    }
  }

  // Second: best-effort kill the current Electron pid record, if it still exists.
  const currentPid = readPidRecord();
  if (currentPid && isAlive(currentPid)) {
    killTree(currentPid);
    await waitForExit(currentPid, 3_000);
  }
}

process.on("SIGINT", () => {
  shutdown("SIGINT").finally(() => process.exit(130));
});
process.on("SIGTERM", () => {
  shutdown("SIGTERM").finally(() => process.exit(143));
});

child.on("exit", (code, signal) => {
  stopHeartbeat();
  if (signal) {
    process.exit(1);
  }
  process.exit(typeof code === "number" ? code : 0);
});
