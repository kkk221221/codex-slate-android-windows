import { useState } from "react";
import type { TurnPlanStep } from "../../../protocol/v2/TurnPlanStep";
import { SessionIcon } from "./SessionIcon";

interface SessionExecutionPlanProps {
  steps: TurnPlanStep[];
}

function labelForStep(step: TurnPlanStep, index: number): string {
  const title = step.step?.trim();
  if (title) {
    return title;
  }
  return `Step ${index + 1}`;
}

function iconForStatus(status: TurnPlanStep["status"]): string {
  switch (status) {
    case "completed":
      return "check";
    case "inProgress":
      return "loader";
    default:
      return "circle";
  }
}

export function SessionExecutionPlan({ steps }: SessionExecutionPlanProps) {
  const [expanded, setExpanded] = useState(true);

  if (steps.length === 0) {
    return null;
  }

  const completedCount = steps.filter((step) => step.status === "completed").length;
  const activeStepIndex = steps.findIndex((step) => step.status === "inProgress");
  const activeStep =
    activeStepIndex >= 0
      ? { index: activeStepIndex, step: steps[activeStepIndex] }
      : null;
  const collapsedSummary = `${completedCount}/${steps.length} complete`;
  const activeSummary = activeStep ? `Working on: ${labelForStep(activeStep.step, activeStep.index)}` : collapsedSummary;

  return (
    <section className="session-plan">
      <div className={`session-plan__card${expanded ? " is-expanded" : " is-collapsed"}`}>
        <div className={`session-plan__header${expanded ? "" : " session-plan__header--collapsed"}`}>
          <div className="session-plan__collapsed-summary">
            <span className="session-plan__collapsed-count">{expanded ? activeSummary : collapsedSummary}</span>
          </div>
          <button
            type="button"
            className="session-plan__toggle"
            aria-expanded={expanded ? "true" : "false"}
            aria-label={expanded ? "Collapse execution plan" : "Expand execution plan"}
            onClick={() => setExpanded((value) => !value)}
          >
            <SessionIcon
              name="chevron-right"
              size={14}
              className={`session-plan__toggle-icon${expanded ? " is-expanded" : ""}`}
            />
          </button>
        </div>
        {expanded ? (
          <div className="session-plan__steps" role="list" aria-label="Execution plan steps">
            {steps.map((step, index) => (
              <div
                key={`step-${index}`}
                className={`session-plan__step session-plan__step--${step.status}`}
                role="listitem"
              >
                <SessionIcon
                  name={iconForStatus(step.status) as "check" | "loader" | "circle"}
                  size={14}
                  className={`session-plan__step-icon${step.status === "inProgress" ? " session-plan__step-icon--spinning" : ""}`}
                />
                <span className="session-plan__step-main">
                  <span className="session-plan__step-label">{labelForStep(step, index)}</span>
                  {step.status === "inProgress" ? (
                    <span className="session-plan__step-note" aria-label="In progress">
                      <SessionIcon
                        name="loader"
                        size={12}
                        className="session-plan__step-note-icon session-plan__step-note-icon--spinning"
                      />
                    </span>
                  ) : null}
                </span>
              </div>
            ))}
          </div>
        ) : null}
      </div>
    </section>
  );
}
