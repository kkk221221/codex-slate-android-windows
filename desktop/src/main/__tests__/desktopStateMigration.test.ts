// @vitest-environment node
import { describe, expect, it } from "vitest";
import { extractDesktopGlobalState } from "../desktopStateMigration";
import { DEFAULT_APPEARANCE_SETTINGS } from "../../shared/appearance";

describe("desktopStateMigration", () => {
  it("copies only desktop-owned keys out of a shared global state payload", () => {
    const extracted = extractDesktopGlobalState({
      "workspace-projects": [{ id: "project-1", primaryRoot: "D:\\github\\codex" }],
      "selected-workspace-project-id": "project-1",
      "thread-workspace-project-ids": { "thread-1": "project-1" },
      "hidden-workspace-project-roots": ["d:/github/hidden"],
      "local-environment-active-file": "default.toml",
      "worktree-keep-count": 4,
      "thread-worktree-owners": { "thread-1": { worktreeGitRoot: "D:\\git", worktreeWorkspaceRoot: "D:\\git" } },
      "electron-saved-workspace-roots": ["D:\\github\\codex"],
      "active-workspace-roots": ["D:\\github\\codex"],
      "electron-workspace-root-labels": { "D:\\github\\codex": "codex" },
      appearance: DEFAULT_APPEARANCE_SETTINGS,
      "electron-persisted-atom-state": { foo: "bar" },
      "prompt-history": ["should", "not", "move"],
    });

    expect(extracted).toEqual({
      "workspace-projects": [{ id: "project-1", primaryRoot: "D:\\github\\codex" }],
      "selected-workspace-project-id": "project-1",
      "thread-workspace-project-ids": { "thread-1": "project-1" },
      "hidden-workspace-project-roots": ["d:/github/hidden"],
      "local-environment-active-file": "default.toml",
      "worktree-keep-count": 4,
      "thread-worktree-owners": { "thread-1": { worktreeGitRoot: "D:\\git", worktreeWorkspaceRoot: "D:\\git" } },
      "electron-saved-workspace-roots": ["D:\\github\\codex"],
      "active-workspace-roots": ["D:\\github\\codex"],
      "electron-workspace-root-labels": { "D:\\github\\codex": "codex" },
      appearance: DEFAULT_APPEARANCE_SETTINGS,
    });
  });
});
