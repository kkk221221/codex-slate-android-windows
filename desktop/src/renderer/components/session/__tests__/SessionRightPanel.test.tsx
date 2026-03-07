import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ToolEventEntry } from "../../../../logic";
import { SessionRightPanel } from "../SessionRightPanel";

function makeToolEvent(partial: Partial<ToolEventEntry> = {}): ToolEventEntry {
  return {
    id: partial.id ?? "event-1",
    timestamp: partial.timestamp ?? 1,
    lastUpdatedAt: partial.lastUpdatedAt ?? partial.timestamp ?? 1,
    kind: partial.kind ?? "itemCompleted",
    threadId: partial.threadId ?? "thread-1",
    turnId: partial.turnId ?? "turn-1",
    itemId: partial.itemId ?? "item-1",
    title: partial.title ?? "command: npm test",
    detail: partial.detail ?? "ok",
    ...(partial.itemStatus ? { itemStatus: partial.itemStatus } : {}),
  };
}

describe("SessionRightPanel", () => {
  it("renders tool event cards with status badges and timestamps", () => {
    render(
      <SessionRightPanel
        open
        tab="toolEvents"
        toolEvents={[
          makeToolEvent({ kind: "itemStarted", title: "command: pnpm lint", detail: "Running lint..." }),
          makeToolEvent({ id: "event-2", kind: "commandOutput", title: "command: pnpm lint", detail: "All clean" }),
        ]}
        planSteps={[]}
        turnDiff=""
        onSelectTab={vi.fn()}
      />,
    );

    expect(screen.getByText("Tool events")).toBeInTheDocument();
    expect(screen.getByText("Running")).toBeInTheDocument();
    expect(screen.getByText("Output")).toBeInTheDocument();
    expect(screen.getByText("Running lint...")).toBeInTheDocument();
    expect(screen.getByText("All clean")).toBeInTheDocument();
  });

  it("renders wrapped shell commands with the inner command title", () => {
    render(
      <SessionRightPanel
        open
        tab="toolEvents"
        toolEvents={[
          makeToolEvent({
            title:
              "command: \"C:\\WINDOWS\\System32\\WindowsPowerShell\\v1.0\\powershell.exe\" -Command 'Get-Content -Raw about_codex_retry.html'",
            detail: "loaded",
          }),
        ]}
        planSteps={[]}
        turnDiff=""
        onSelectTab={vi.fn()}
      />,
    );

    expect(screen.getByText("Get-Content -Raw about_codex_retry.html")).toBeInTheDocument();
    expect(screen.queryByText(/powershell\.exe/i)).not.toBeInTheDocument();
  });

  it("renders failed lifecycle items as Failed instead of Done", () => {
    render(
      <SessionRightPanel
        open
        tab="toolEvents"
        toolEvents={[
          makeToolEvent({
            kind: "itemCompleted",
            title: "command: pnpm lint",
            detail: "Command exited with code 1",
            itemStatus: "failed",
          }),
        ]}
        planSteps={[]}
        turnDiff=""
        onSelectTab={vi.fn()}
      />,
    );

    expect(screen.getByLabelText("Failed")).toBeInTheDocument();
    expect(screen.queryByText("Done")).not.toBeInTheDocument();
    expect(screen.getByText("Command exited with code 1")).toBeInTheDocument();
  });

  it("renders plan progress and diff stats in the refined panel layout", () => {
    const { rerender } = render(
      <SessionRightPanel
        open
        tab="plan"
        toolEvents={[]}
        planSteps={[
          { step: "Inspect reducer flow", status: "completed" },
          { step: "Wire final renderer", status: "inProgress" },
        ]}
        turnDiff=""
        onSelectTab={vi.fn()}
      />,
    );

    expect(screen.getByText("Execution plan")).toBeInTheDocument();
    expect(screen.getByText("1/2 complete")).toBeInTheDocument();
    expect(screen.getByText("In progress")).toBeInTheDocument();

    rerender(
      <SessionRightPanel
        open
        tab="diff"
        toolEvents={[]}
        planSteps={[]}
        turnDiff={"@@ -1,2 +1,2 @@\n-old line\n+new line"}
        onSelectTab={vi.fn()}
      />,
    );

    expect(screen.getByText("+1")).toBeInTheDocument();
    expect(screen.getByText("-1")).toBeInTheDocument();
    expect(screen.getByText("@@ -1,2 +1,2 @@")).toBeInTheDocument();
    expect(screen.getByText("+new line")).toBeInTheDocument();
  });
});
