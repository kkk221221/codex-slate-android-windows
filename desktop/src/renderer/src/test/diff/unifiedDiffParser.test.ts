import { describe, expect, it } from "vitest";
import { parseUnifiedDiff } from "../../ui/diff/unifiedDiffParser";

describe("parseUnifiedDiff", () => {
  it("parses multi-file unified diff with hunk line numbers", () => {
    const diff = [
      "diff --git a/src/a.ts b/src/a.ts",
      "--- a/src/a.ts",
      "+++ b/src/a.ts",
      "@@ -2,2 +2,3 @@ export const a = 1;",
      " line-a",
      "-line-b",
      "+line-b2",
      "+line-c",
      "diff --git a/src/b.ts b/src/b.ts",
      "--- a/src/b.ts",
      "+++ b/src/b.ts",
      "@@ -1 +1 @@",
      "-old-b",
      "+new-b",
    ].join("\n");

    const parsed = parseUnifiedDiff(diff);

    expect(parsed.files).toHaveLength(2);
    expect(parsed.rows.some((row) => row.type === "hunk")).toBe(true);
    expect(parsed.maxLineNumber).toBe(4);
    expect(parsed.lineNumberDigits).toBe(2);

    const addRow = parsed.rows.find((row) => row.text === "+line-c");
    expect(addRow?.newLineNumber).toBe(4);
    expect(addRow?.oldLineNumber).toBeNull();
  });

  it("preserves rename metadata in file display path", () => {
    const diff = [
      "diff --git a/old-name.ts b/new-name.ts",
      "similarity index 100%",
      "rename from old-name.ts",
      "rename to new-name.ts",
    ].join("\n");

    const parsed = parseUnifiedDiff(diff);
    expect(parsed.files).toHaveLength(1);
    expect(parsed.files[0]?.oldPath).toBe("old-name.ts");
    expect(parsed.files[0]?.newPath).toBe("new-name.ts");
    expect(parsed.files[0]?.displayPath).toBe("old-name.ts -> new-name.ts");
  });

  it("creates a synthetic patch file when hunk exists without file headers", () => {
    const parsed = parseUnifiedDiff("@@ -1 +1 @@\n-old\n+new");

    expect(parsed.files).toHaveLength(1);
    expect(parsed.files[0]?.displayPath).toBe("Patch 1");
    expect(parsed.rows).toHaveLength(3);
  });

  it("returns empty parse result for blank diff", () => {
    const parsed = parseUnifiedDiff("\n");

    expect(parsed.files).toHaveLength(0);
    expect(parsed.rows).toHaveLength(0);
    expect(parsed.lineNumberDigits).toBe(2);
  });
});
