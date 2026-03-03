import { describe, expect, it } from "vitest";
import {
  PERF_BUDGET,
  sampleFirstScreenTimeline,
  sampleLongDiffWindow,
  sampleLongSessionWindow,
} from "../../ui/perf/renderSampling";

describe("renderSampling", () => {
  it("samples first-screen timeline budget", () => {
    const within = sampleFirstScreenTimeline(PERF_BUDGET.firstScreenMaxTimelineEntries);
    const over = sampleFirstScreenTimeline(PERF_BUDGET.firstScreenMaxTimelineEntries + 1);

    expect(within.withinBudget).toBe(true);
    expect(over.withinBudget).toBe(false);
  });

  it("samples long-session rendered window budget", () => {
    const within = sampleLongSessionWindow(PERF_BUDGET.longSessionWindowEntries);
    const over = sampleLongSessionWindow(PERF_BUDGET.longSessionWindowEntries + 10);

    expect(within.withinBudget).toBe(true);
    expect(over.withinBudget).toBe(false);
  });

  it("samples long-diff rendered row budget", () => {
    const within = sampleLongDiffWindow(PERF_BUDGET.longDiffRenderedRows);
    const over = sampleLongDiffWindow(PERF_BUDGET.longDiffRenderedRows + 5);

    expect(within.withinBudget).toBe(true);
    expect(over.withinBudget).toBe(false);
  });
});

