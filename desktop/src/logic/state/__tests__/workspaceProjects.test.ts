import { describe, expect, it } from "vitest";
import type { ThreadListEntry } from "../appTypes";
import { normalizeWorkspacePath, resolveThreadProjectId } from "../session/workspaceProjects";

function makeThread(
  partial: Partial<ThreadListEntry> & Pick<ThreadListEntry, "id" | "preview" | "cwd">,
): ThreadListEntry {
  return {
    id: partial.id,
    preview: partial.preview,
    name: partial.name ?? null,
    modelProvider: partial.modelProvider ?? "openai",
    cwd: partial.cwd,
    createdAt: partial.createdAt ?? 1,
    updatedAt: partial.updatedAt ?? 1,
    status: partial.status ?? { type: "idle" },
    archived: partial.archived ?? false,
    ephemeral: partial.ephemeral ?? false,
  };
}

describe("workspaceProjects", () => {
  it("prefers the most specific matching directory when roots are nested", () => {
    const thread = makeThread({
      id: "thread-core",
      preview: "Investigate core issue",
      cwd: "D:/github/codex/codex-full/core",
    });
    const projects = [
      {
        id: "project-parent",
        name: "codex-full",
        roots: ["D:/github/codex/codex-full"],
        primaryRoot: "D:/github/codex/codex-full",
        createdAt: 1,
        updatedAt: 1,
      },
      {
        id: "project-child",
        name: "core",
        roots: ["D:/github/codex/codex-full/core"],
        primaryRoot: "D:/github/codex/codex-full/core",
        createdAt: 1,
        updatedAt: 1,
      },
    ];

    expect(resolveThreadProjectId(thread, projects, {})).toBe("project-child");
  });

  it("still honors an explicit thread assignment over path inference", () => {
    const thread = makeThread({
      id: "thread-core",
      preview: "Investigate core issue",
      cwd: "D:/github/codex/codex-full/core",
    });
    const projects = [
      {
        id: "project-parent",
        name: "codex-full",
        roots: ["D:/github/codex/codex-full"],
        primaryRoot: "D:/github/codex/codex-full",
        createdAt: 1,
        updatedAt: 1,
      },
      {
        id: "project-child",
        name: "core",
        roots: ["D:/github/codex/codex-full/core"],
        primaryRoot: "D:/github/codex/codex-full/core",
        createdAt: 1,
        updatedAt: 1,
      },
    ];

    expect(resolveThreadProjectId(thread, projects, { "thread-core": "project-parent" })).toBe("project-parent");
  });

  it("matches Windows extended paths against regular directory roots", () => {
    const thread = makeThread({
      id: "thread-win32",
      preview: "Investigate repo issue",
      cwd: "\\\\?\\D:\\github\\codex\\codex-full\\11",
    });
    const projects = [
      {
        id: "project-11",
        name: "11",
        roots: ["D:\\github\\codex\\codex-full\\11"],
        primaryRoot: "D:\\github\\codex\\codex-full\\11",
        createdAt: 1,
        updatedAt: 1,
      },
    ];

    expect(resolveThreadProjectId(thread, projects, {})).toBe("project-11");
  });

  it("normalizes Windows extended paths into comparable workspace paths", () => {
    expect(normalizeWorkspacePath("\\\\?\\C:\\Users\\kkk\\Desktop\\11")).toBe("c:/users/kkk/desktop/11");
    expect(normalizeWorkspacePath("C:/Users/kkk/Desktop/11/")).toBe("c:/users/kkk/desktop/11");
  });
});
