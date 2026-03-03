import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DiffVirtualizedView } from "../../ui/diff/DiffVirtualizedView";

function buildLongDiff(lineCount: number): string {
  const lines = [
    "diff --git a/src/long.ts b/src/long.ts",
    "--- a/src/long.ts",
    "+++ b/src/long.ts",
    `@@ -1,${lineCount} +1,${lineCount} @@`,
  ];

  for (let index = 1; index <= lineCount; index += 1) {
    lines.push(`-${index}-old`);
    lines.push(`+${index}-new`);
  }

  return lines.join("\n");
}

describe("DiffVirtualizedView", () => {
  it("renders parsed diff rows with tokenized content", () => {
    const diffText = [
      "diff --git a/src/example.ts b/src/example.ts",
      "--- a/src/example.ts",
      "+++ b/src/example.ts",
      "@@ -1 +1 @@",
      "-before-token",
      "+after-token",
    ].join("\n");

    const { container } = render(
      <DiffVirtualizedView diffText={diffText} mode="thread" ariaLabel="tokenized-diff" />,
    );

    expect(container.querySelector(".diff-row-add")).toBeInTheDocument();
    expect(container.querySelector(".diff-row-delete")).toBeInTheDocument();
    expect(screen.getByText("after-token")).toBeInTheDocument();
  });

  it("virtualizes long diff rows and updates window on scroll", () => {
    const diffText = buildLongDiff(200);

    render(
      <DiffVirtualizedView
        diffText={diffText}
        mode="thread"
        maxHeight={88}
        ariaLabel="long-diff-window"
      />,
    );

    expect(screen.queryByText("180-new")).not.toBeInTheDocument();

    const viewport = screen.getByRole("region", { name: "long-diff-window" });
    fireEvent.scroll(viewport, { target: { scrollTop: 8200 } });

    expect(screen.getByText("180-new")).toBeInTheDocument();
  });

  it("emits long diff sampling attributes", () => {
    const diffText = buildLongDiff(20);

    const { container } = render(
      <DiffVirtualizedView diffText={diffText} mode="review" ariaLabel="sampling-diff" />,
    );

    const root = container.querySelector(".diff-view-review");
    expect(root).toHaveAttribute("data-perf-long-diff");
    expect(root).toHaveAttribute("data-perf-long-diff-budget", "180");
    expect(root).toHaveAttribute("data-perf-long-diff-within-budget");
  });

  it("renders file-diff hover tool affordance per diff row", () => {
    const diffText = [
      "diff --git a/src/example.ts b/src/example.ts",
      "--- a/src/example.ts",
      "+++ b/src/example.ts",
      "@@ -1 +1 @@",
      "-before-token",
      "+after-token",
    ].join("\n");

    const { container } = render(
      <DiffVirtualizedView diffText={diffText} mode="thread" ariaLabel="hover-tool-diff" />,
    );

    const addRow = container.querySelector('.diff-row-add[data-file-diff-row="add"]');
    expect(addRow).toBeInTheDocument();
    expect(addRow).toHaveClass("group/file-diff");
    expect(addRow?.querySelector(".diff-row-tools")).toBeInTheDocument();
    expect(addRow?.querySelector(".diff-row-tool-btn")).toHaveAttribute(
      "aria-label",
      "Diff tools: added line actions",
    );
  });
});

