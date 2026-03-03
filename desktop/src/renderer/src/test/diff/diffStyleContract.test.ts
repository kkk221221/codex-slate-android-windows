import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const testDir = dirname(fileURLToPath(import.meta.url));
const diffCssPath = resolve(testDir, "../../ui/diff/diffVirtualizedView.css");
const diffCss = readFileSync(diffCssPath, "utf8");

describe("diff style contract", () => {
  it("keeps virtualized intrinsic-size anchors", () => {
    expect(diffCss).toContain(".review-diff-virtualized");
    expect(diffCss).toContain("contain-intrinsic-size: auto 360px");
    expect(diffCss).toContain(".thread-diff-virtualized");
    expect(diffCss).toContain("contain-intrinsic-size: auto 40vh");
  });

  it("keeps line-number width and line-height formula", () => {
    expect(diffCss).toContain("--diffs-min-number-column-width: 4ch");
    expect(diffCss).toContain("--diffs-line-height: calc(var(--diffs-font-size, 12px) * 1.8)");
    expect(diffCss).toMatch(/min-width:\s*var\(\s*--diffs-min-number-column-width,\s*var\(--diffs-min-number-column-width-default,\s*3ch\)\s*\)/m);
  });

  it("keeps token-mapped diff colors and container query", () => {
    expect(diffCss).toContain("--diffs-addition-color-override");
    expect(diffCss).toContain("--color-token-git-decoration-added-resource-foreground");
    expect(diffCss).toContain("--vscode-diffEditor-insertedTextForeground");
    expect(diffCss).not.toContain("#8e99b9");
    expect(diffCss).not.toContain("#d8e2ff");
    expect(diffCss).not.toContain("#cbd4f1");
    expect(diffCss).not.toContain("#ff9f95");
    expect(diffCss).not.toContain("#91e7ad");
    expect(diffCss).not.toContain("#9ca8c8");
    expect(diffCss).toContain("@container diff-header (min-width: 20rem)");
  });

  it("keeps file-diff row hover tool state selectors", () => {
    expect(diffCss).toContain(".group\\/file-diff:hover .diff-row-tools");
    expect(diffCss).toContain(".diff-row-tool-btn");
  });
});
