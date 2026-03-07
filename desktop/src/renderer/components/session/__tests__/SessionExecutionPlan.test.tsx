import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SessionExecutionPlan } from "../SessionExecutionPlan";

describe("SessionExecutionPlan", () => {
  it("surfaces lifecycle progress for completed, active, and pending steps", () => {
    render(
      <SessionExecutionPlan
        steps={[
          { step: "Inspect config", status: "completed" },
          { step: "Patch MCP file", status: "inProgress" },
          { step: "Verify restart flow", status: "pending" },
        ]}
      />,
    );

    expect(screen.queryByText("Execution plan")).not.toBeInTheDocument();
    expect(screen.queryByText("1/3 complete")).not.toBeInTheDocument();
    expect(screen.getByText("Working on: Patch MCP file")).toBeInTheDocument();
    expect(screen.getByLabelText("In progress")).toBeInTheDocument();
    expect(screen.queryByText("Done")).not.toBeInTheDocument();
    expect(screen.queryByText("Pending")).not.toBeInTheDocument();
  });

  it("renders all available steps instead of truncating after five", () => {
    render(
      <SessionExecutionPlan
        steps={[
          { step: "Step 1", status: "completed" },
          { step: "Step 2", status: "completed" },
          { step: "Step 3", status: "completed" },
          { step: "Step 4", status: "completed" },
          { step: "Step 5", status: "completed" },
          { step: "Step 6", status: "pending" },
        ]}
      />,
    );

    expect(screen.getByText("Step 6")).toBeInTheDocument();
    expect(screen.queryByText("All 6 steps complete")).not.toBeInTheDocument();
  });

  it("collapses to a single summary row and restores the list when expanded", () => {
    render(
      <SessionExecutionPlan
        steps={[
          { step: "Inspect config", status: "completed" },
          { step: "Patch MCP file", status: "inProgress" },
          { step: "Verify restart flow", status: "pending" },
        ]}
      />,
    );

    fireEvent.click(screen.getByLabelText("Collapse execution plan"));

    expect(screen.getByText("1/3 complete")).toBeInTheDocument();
    expect(screen.getByLabelText("Expand execution plan")).toBeInTheDocument();
    expect(screen.queryByText("Inspect config")).not.toBeInTheDocument();
    expect(screen.queryByText("Verify restart flow")).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("Expand execution plan"));

    expect(screen.getByText("Inspect config")).toBeInTheDocument();
    expect(screen.getByText("Verify restart flow")).toBeInTheDocument();
  });
});
