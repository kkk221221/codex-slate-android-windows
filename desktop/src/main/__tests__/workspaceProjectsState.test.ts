// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  assignThreadWorkspaceProjectInState,
  createWorkspaceProjectInState,
  migrateLegacyWorkspaceRootsState,
  normalizeWorkspaceProjectsState,
  removeWorkspaceProjectRootFromState,
  syncWorkspaceProjectsWithThreads,
  toLegacyWorkspaceRootsState,
  workspaceProjectPathKey,
  type WorkspaceProjectsStateRecord,
} from "../workspaceProjectsState";

function makeState(partial?: Partial<WorkspaceProjectsStateRecord>): WorkspaceProjectsStateRecord {
  return {
    projects: partial?.projects ?? [],
    selectedProjectId: partial?.selectedProjectId ?? null,
    threadProjectIdsByThreadId: partial?.threadProjectIdsByThreadId ?? {},
    hiddenRootPathKeys: partial?.hiddenRootPathKeys ?? [],
  };
}

describe("workspaceProjectsState", () => {
  it("does not force a default directory group when no directories are configured", () => {
    const state = normalizeWorkspaceProjectsState(makeState());

    expect(state.projects).toEqual([]);
    expect(state.selectedProjectId).toBeNull();
  });

  it("syncs loaded threads into explicit directory groups and thread assignments", () => {
    const state = makeState({
      projects: [
        {
          id: "project-1",
          name: "codex",
          roots: ["D:\\github\\codex"],
          primaryRoot: "D:\\github\\codex",
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      selectedProjectId: "project-1",
    });

    const synced = syncWorkspaceProjectsWithThreads(state, [
      { id: "thread-1", cwd: "D:\\github\\codex" },
      { id: "thread-2", cwd: "D:\\github\\other-repo" },
    ]);

    expect(synced.projects.map((project) => project.primaryRoot)).toEqual([
      "D:\\github\\other-repo",
      "D:\\github\\codex",
    ]);
    expect(synced.threadProjectIdsByThreadId["thread-1"]).toBe("project-1");
    expect(synced.threadProjectIdsByThreadId["thread-2"]).toBe(
      synced.projects.find((project) => project.primaryRoot === "D:\\github\\other-repo")?.id,
    );
    expect(synced.selectedProjectId).toBe("project-1");
  });

  it("keeps removed directories hidden instead of recreating them from historical threads", () => {
    const created = createWorkspaceProjectInState(makeState(), "D:\\github\\codex", "codex");
    const projectId = created.projects[0]?.id ?? "";
    const assigned = assignThreadWorkspaceProjectInState(created, "thread-1", projectId);
    const removed = removeWorkspaceProjectRootFromState(assigned, projectId, "D:\\github\\codex");
    const synced = syncWorkspaceProjectsWithThreads(removed, [{ id: "thread-1", cwd: "D:\\github\\codex" }]);

    expect(synced.projects).toHaveLength(0);
    expect(synced.threadProjectIdsByThreadId).toEqual({});
    expect(synced.hiddenRootPathKeys).toContain(workspaceProjectPathKey("D:\\github\\codex"));
  });

  it("splits legacy multi-root projects into single-root directory groups", () => {
    const normalized = normalizeWorkspaceProjectsState(
      makeState({
        projects: [
          {
            id: "project-legacy",
            name: "codex",
            roots: ["D:\\github\\codex", "D:\\github\\codex\\core"],
            primaryRoot: "D:\\github\\codex",
            createdAt: 1,
            updatedAt: 1,
          },
        ],
      }),
    );

    expect(normalized.projects).toHaveLength(2);
    expect(normalized.projects.map((project) => project.primaryRoot)).toContain("D:\\github\\codex");
    expect(normalized.projects.map((project) => project.primaryRoot)).toContain("D:\\github\\codex\\core");
    expect(normalized.projects.every((project) => project.roots.length === 1)).toBe(true);
  });

  it("uses stable ids when splitting legacy multi-root directory groups", () => {
    const state = makeState({
      projects: [
        {
          id: "project-legacy",
          name: "codex",
          roots: ["D:\\github\\codex", "D:\\github\\codex\\core"],
          primaryRoot: "D:\\github\\codex",
          createdAt: 1,
          updatedAt: 1,
        },
      ],
    });

    const first = normalizeWorkspaceProjectsState(state);
    const second = normalizeWorkspaceProjectsState(state);

    expect(first.projects.map((project) => project.id)).toEqual(second.projects.map((project) => project.id));
  });

  it("normalizes Windows extended paths so picked directories and thread cwd match", () => {
    const synced = syncWorkspaceProjectsWithThreads(
      createWorkspaceProjectInState(makeState(), "D:\\github\\codex\\codex-full\\11", "11"),
      [{ id: "thread-11", cwd: "\\\\?\\D:\\github\\codex\\codex-full\\11" }],
    );

    expect(synced.projects).toHaveLength(1);
    expect(synced.threadProjectIdsByThreadId["thread-11"]).toBe(synced.projects[0]?.id);
  });

  it("migrates legacy saved workspace roots so directories survive restart before any thread sync", () => {
    const migrated = migrateLegacyWorkspaceRootsState(
      ["D:\\github\\codex\\codex-full\\11", "D:\\github\\codex\\codex-full\\core", "C:\\Users\\kkk"],
      ["D:\\github\\codex\\codex-full\\11"],
      { "C:\\Users\\kkk": "kkk" },
    );

    expect(migrated).not.toBeNull();
    expect(migrated?.projects.map((project) => project.primaryRoot)).toEqual([
      "D:\\github\\codex\\codex-full\\11",
      "D:\\github\\codex\\codex-full\\core",
      "C:\\Users\\kkk",
    ]);
    expect(migrated?.selectedProjectId).toBe(migrated?.projects[0]?.id ?? null);
    expect(migrated?.projects.find((project) => project.primaryRoot === "C:\\Users\\kkk")?.name).toBe("kkk");
  });

  it("mirrors current directory groups back into legacy root keys", () => {
    const snapshot = normalizeWorkspaceProjectsState(
      makeState({
        projects: [
          {
            id: "project-1",
            name: "11",
            roots: ["D:\\github\\codex\\codex-full\\11"],
            primaryRoot: "D:\\github\\codex\\codex-full\\11",
            createdAt: 2,
            updatedAt: 2,
          },
          {
            id: "project-2",
            name: "默认 kkk",
            roots: ["C:\\Users\\kkk"],
            primaryRoot: "C:\\Users\\kkk",
            createdAt: 1,
            updatedAt: 1,
          },
        ],
        selectedProjectId: "project-2",
      }),
    );

    expect(toLegacyWorkspaceRootsState(snapshot)).toEqual({
      savedRoots: ["D:\\github\\codex\\codex-full\\11", "C:\\Users\\kkk"],
      activeRoots: ["C:\\Users\\kkk"],
      labels: { "C:\\Users\\kkk": "默认 kkk" },
    });
  });
});
