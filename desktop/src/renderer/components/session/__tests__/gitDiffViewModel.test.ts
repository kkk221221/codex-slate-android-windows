import { describe, expect, it } from "vitest";
import {
  buildGitChangesFileTree,
  buildGitDiffSplitRows,
  filterGitChangesFiles,
  parseGitChangesViewModel,
} from "../gitDiffViewModel";

describe("gitDiffViewModel", () => {
  it("parses staged, unstaged, and untracked diffs into file summaries", () => {
    const model = parseGitChangesViewModel({
      stagedDiff: [
        "diff --git a/src/app.ts b/src/app.ts",
        "index 1111111..2222222 100644",
        "--- a/src/app.ts",
        "+++ b/src/app.ts",
        "@@ -1,2 +1,3 @@",
        " const ready = true;",
        "+console.log('staged');",
        " export { ready };",
      ].join("\n"),
      unstagedDiff: [
        "diff --git a/src/name.ts b/src/name.ts",
        "index 3333333..4444444 100644",
        "--- a/src/name.ts",
        "+++ b/src/name.ts",
        "@@ -1 +1 @@",
        "-export const name = 'before';",
        "+export const name = 'after';",
      ].join("\n"),
      untrackedDiff: [
        "diff --git a/new-file.ts b/new-file.ts",
        "new file mode 100644",
        "index 0000000..5555555",
        "--- /dev/null",
        "+++ b/new-file.ts",
        "@@ -0,0 +1 @@",
        "+export const created = true;",
      ].join("\n"),
    });

    expect(model.summary).toEqual({ files: 3, added: 3, removed: 1 });
    expect(model.summaryByScope.staged.files).toBe(1);
    expect(model.summaryByScope.unstaged.files).toBe(1);
    expect(model.summaryByScope.untracked.files).toBe(1);
    expect(model.files.map((file) => file.displayPath)).toEqual(["src/app.ts", "src/name.ts", "new-file.ts"]);
    expect(model.files.map((file) => file.changeType)).toEqual(["M", "M", "A"]);
  });

  it("filters parsed files by scope", () => {
    const model = parseGitChangesViewModel({
      stagedDiff: [
        "diff --git a/src/app.ts b/src/app.ts",
        "index 1111111..2222222 100644",
        "--- a/src/app.ts",
        "+++ b/src/app.ts",
        "@@ -1 +1,2 @@",
        " export const ready = true;",
        "+export const value = 1;",
      ].join("\n"),
      unstagedDiff: "",
      untrackedDiff: "",
    });

    expect(filterGitChangesFiles(model, "all")).toHaveLength(1);
    expect(filterGitChangesFiles(model, "staged")).toHaveLength(1);
    expect(filterGitChangesFiles(model, "unstaged")).toHaveLength(0);
  });

  it("builds split rows and a file tree from parsed files", () => {
    const model = parseGitChangesViewModel({
      stagedDiff: [
        "diff --git a/src/app.ts b/src/app.ts",
        "index 1111111..2222222 100644",
        "--- a/src/app.ts",
        "+++ b/src/app.ts",
        "@@ -1 +1 @@",
        "-export const value = 'before';",
        "+export const value = 'after';",
      ].join("\n"),
      unstagedDiff: [
        "diff --git a/src/nested/name.ts b/src/nested/name.ts",
        "index 3333333..4444444 100644",
        "--- a/src/nested/name.ts",
        "+++ b/src/nested/name.ts",
        "@@ -1 +1,2 @@",
        " export const ready = true;",
        "+export const nested = true;",
      ].join("\n"),
      untrackedDiff: "",
    });

    const splitRows = buildGitDiffSplitRows(model.files[0]!.hunks[0]!);
    const tree = buildGitChangesFileTree(model.files);

    expect(splitRows).toHaveLength(1);
    expect(splitRows[0]?.kind).toBe("modify");
    expect(tree[0]?.name).toBe("src");
    expect(tree[0]?.children[0]?.name).toBe("nested");
    expect(tree[0]?.children[1]?.name).toBe("app.ts");
  });
});
