import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, describe, expect, it } from "vitest";
import { resolveOpenPathTarget } from "../openPathTarget";

const createdPaths: string[] = [];

async function makeTempRoot(name: string): Promise<string> {
  const root = join(tmpdir(), `codex-open-path-${Date.now()}-${Math.random().toString(16).slice(2)}-${name}`);
  createdPaths.push(root);
  await mkdir(root, { recursive: true });
  return root;
}

afterEach(async () => {
  await Promise.all(
    createdPaths.splice(0, createdPaths.length).map((target) =>
      rm(target, { recursive: true, force: true }),
    ),
  );
});

describe("resolveOpenPathTarget", () => {
  it("returns the original path when the target exists", async () => {
    const root = await makeTempRoot("exists");
    const filePath = join(root, "config.toml");
    await writeFile(filePath, "enabled = true\n", "utf8");

    await expect(resolveOpenPathTarget(filePath)).resolves.toBe(filePath);
  });

  it("falls back to the nearest existing parent when the target file does not exist", async () => {
    const root = await makeTempRoot("fallback");
    const projectPath = join(root, "11");
    await mkdir(projectPath, { recursive: true });
    const missingPath = join(projectPath, ".codex", "config.toml");

    await expect(resolveOpenPathTarget(missingPath)).resolves.toBe(projectPath);
  });
});
