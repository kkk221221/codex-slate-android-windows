// @vitest-environment node
import { describe, expect, it } from "vitest";
import { getCodexBinaryCandidates, resolveCodexBinaryPath } from "../codexBinary";

const baseOptions = {
  cwd: "D:/github/codex/codex-full/desktop",
  resourcesPath: "D:/github/codex/codex-full/desktop/dist/resources",
  platform: "win32" as const,
  arch: "x64",
};

describe("codexBinary", () => {
  it("prefers an explicit override path", () => {
    const result = resolveCodexBinaryPath({
      ...baseOptions,
      isPackaged: false,
      overridePath: "D:/custom/bin/codex.exe",
      exists: (candidate) => candidate === "D:\\custom\\bin\\codex.exe",
    });

    expect(result).toBe("D:\\custom\\bin\\codex.exe");
  });

  it("prioritizes build artifacts and local targets before build-resources in dev", () => {
    const candidates = getCodexBinaryCandidates({
      ...baseOptions,
      isPackaged: false,
    });

    expect(candidates).toEqual([
      "D:\\github\\codex\\codex-full\\desktop\\dist\\resources\\codex.exe",
      "D:\\github\\codex\\codex-full\\desktop\\dist\\resources\\bin\\win32\\x64\\codex.exe",
      "D:\\github\\codex\\codex-full\\artifacts\\bin\\win32\\x64\\codex.exe",
      "D:\\github\\codex\\codex-full\\artifacts\\bin\\win32\\codex.exe",
      "D:\\github\\codex\\codex-full\\artifacts\\bin\\codex.exe",
      "D:\\github\\codex\\codex-full\\core\\target\\release\\codex.exe",
      "D:\\github\\codex\\codex-full\\core\\target\\debug\\codex.exe",
      "D:\\github\\codex\\codex-full\\desktop\\build-resources\\backend\\codex.exe",
    ]);
  });

  it("resolves the first existing dev candidate without falling through to build-resources", () => {
    const existing = new Set([
      "D:\\github\\codex\\codex-full\\artifacts\\bin\\codex.exe",
      "D:\\github\\codex\\codex-full\\desktop\\build-resources\\backend\\codex.exe",
    ]);

    const result = resolveCodexBinaryPath({
      ...baseOptions,
      isPackaged: false,
      exists: (candidate) => existing.has(candidate),
    });

    expect(result).toBe("D:\\github\\codex\\codex-full\\artifacts\\bin\\codex.exe");
  });

  it("uses packaged resources only in packaged mode", () => {
    const candidates = getCodexBinaryCandidates({
      ...baseOptions,
      isPackaged: true,
    });

    expect(candidates).toEqual([
      "D:\\github\\codex\\codex-full\\desktop\\dist\\resources\\codex.exe",
      "D:\\github\\codex\\codex-full\\desktop\\dist\\resources\\bin\\win32\\x64\\codex.exe",
    ]);
  });
});
