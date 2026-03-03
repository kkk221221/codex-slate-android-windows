// @vitest-environment node
import { mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

process.env.VITEST = "true";

vi.mock("electron", () => ({
  app: {
    setPath: vi.fn(),
    setAppLogsPath: vi.fn(),
    commandLine: { appendSwitch: vi.fn() },
    whenReady: vi.fn(() => Promise.resolve()),
    on: vi.fn(),
    quit: vi.fn(),
  },
  BrowserWindow: vi.fn(),
  ipcMain: { handle: vi.fn() },
  shell: { openExternal: vi.fn() },
}));

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "codex-main-write-"));
  tempDirs.push(dir);
  return dir;
}

async function tryCreateFileSymlink(targetPath: string, symlinkPath: string): Promise<boolean> {
  try {
    await symlink(targetPath, symlinkPath, "file");
    return true;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "EPERM" || code === "EACCES" || code === "UNKNOWN") {
      return false;
    }
    throw error;
  }
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (!dir) {
      continue;
    }
    await rm(dir, { recursive: true, force: true });
  }
});

describe("main file write security", () => {
  it("writes regular files successfully", async () => {
    const { writeTextFileEnsuringParent } = await import("../index");
    const root = await makeTempDir();
    const filePath = join(root, "safe", "settings.toml");

    await writeTextFileEnsuringParent(filePath, "key = \"value\"\n");

    await expect(readFile(filePath, "utf8")).resolves.toBe("key = \"value\"\n");
  });

  it("rejects writing through a symlink path", async () => {
    const { writeTextFileEnsuringParent } = await import("../index");
    const root = await makeTempDir();
    const realFile = join(root, "real.toml");
    const linkFile = join(root, "link.toml");
    await writeFile(realFile, "seed\n", "utf8");

    const symlinkCreated = await tryCreateFileSymlink(realFile, linkFile);
    if (!symlinkCreated) {
      return;
    }

    await expect(writeTextFileEnsuringParent(linkFile, "mutated\n")).rejects.toThrow(
      /symbolic link/i,
    );
    await expect(readFile(realFile, "utf8")).resolves.toBe("seed\n");
  });
});
