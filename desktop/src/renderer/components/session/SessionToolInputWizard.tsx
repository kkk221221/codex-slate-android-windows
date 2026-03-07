import { useMemo, useState } from "react";
import type { ApprovalDecisionInput, ToolInputApprovalRequest } from "../../../logic";
import { SessionIcon } from "./SessionIcon";

interface SessionToolInputWizardProps {
  approval: ToolInputApprovalRequest;
  onSubmitDecision: (approvalId: string, decision: ApprovalDecisionInput) => void;
}

type AnswerState = Record<string, string[]>;

function buildDecision(answers: AnswerState): ApprovalDecisionInput {
  return `toolInput:${JSON.stringify(answers)}`;
}

function readSingleAnswer(answers: AnswerState, questionId: string): string {
  return answers[questionId]?.[0] ?? "";
}

function hasAnswer(answers: AnswerState, questionId: string): boolean {
  return readSingleAnswer(answers, questionId).trim().length > 0;
}

function Keycap({ label, size = "md" }: { label: string; size?: "sm" | "md" }) {
  return (
    <span className={`keycap${size === "sm" ? " keycap--sm" : ""}`} aria-hidden="true">
      {label}
    </span>
  );
}

export function SessionToolInputWizard({ approval, onSubmitDecision }: SessionToolInputWizardProps) {
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<AnswerState>({});
  const [validationError, setValidationError] = useState<string | null>(null);
  const [revealSecret, setRevealSecret] = useState(false);

  const total = approval.params.questions.length;
  const question = approval.params.questions[index] ?? null;

  const canGoPrev = index > 0;
  const isLast = index >= total - 1;
  const currentAnswered = question ? hasAnswer(answers, question.id) : false;

  const selectedLabel = useMemo(() => {
    if (!question) {
      return "";
    }
    return readSingleAnswer(answers, question.id);
  }, [answers, question]);

  if (!question) {
    return null;
  }

  if (approval.submitted && approval.selectedDecision?.startsWith("toolInput:")) {
    const json = approval.selectedDecision.slice("toolInput:".length).trim();
    const payload = json ? json : "{}";
    return (
      <section className="tool-input-card tool-input-card--submitted">
        <div className="tool-input-card__title">Input submitted</div>
        <div className="tool-input-card__sub">ToolRequestUserInputResponse.answers:</div>
        <div className="approval-code-block approval-code-block--rounded">
          <pre className="approval-code-block__pre">{payload}</pre>
        </div>
      </section>
    );
  }

  const setSingleAnswer = (value: string) => {
    setAnswers((prev) => {
      const existing = prev[question.id] ?? [];
      const next: string[] = [value];
      if (value === "Other" && existing.length > 1) {
        next.push(existing[1] ?? "");
      }
      return {
        ...prev,
        [question.id]: next,
      };
    });
    setValidationError(null);
  };

  const setOtherDetail = (value: string) => {
    setAnswers((prev) => {
      const existing = prev[question.id] ?? [];
      if (existing[0] !== "Other") {
        return prev;
      }
      return {
        ...prev,
        [question.id]: ["Other", value],
      };
    });
    setValidationError(null);
  };

  const onNext = () => {
    if (!currentAnswered) {
      setValidationError("This field is required (client-side validation).");
      return;
    }
    if (isLast) {
      onSubmitDecision(approval.id, buildDecision(answers));
      return;
    }
    setIndex((value) => value + 1);
    setValidationError(null);
  };

  const onCancel = () => {
    onSubmitDecision(approval.id, buildDecision({}));
  };

  const singleQuestion = total === 1;
  if (singleQuestion) {
    const counter = `${index + 1}/${total}`;
    const selected = readSingleAnswer(answers, question.id);
    const otherDetail = (answers[question.id] ?? [])[1] ?? "";
    const showOtherDetail = question.isOther && selected === "Other";
    const canSubmit = !approval.submitting && currentAnswered && (!showOtherDetail || otherDetail.trim().length > 0);

    const submit = () => {
      if (!currentAnswered) {
        setValidationError("This field is required (client-side validation).");
        return;
      }
      if (showOtherDetail && otherDetail.trim().length === 0) {
        setValidationError("This field is required (client-side validation).");
        return;
      }
      onSubmitDecision(approval.id, buildDecision(answers));
    };

    return (
      <section className={`tool-input-card${validationError ? " tool-input-card--error" : ""}`}>
        <div className="tool-input-card__hdr">
          <span className="tool-input-card__hdr-title">Input required</span>
          <span className="tool-input-card__hdr-counter">{counter}</span>
        </div>
        <div className="tool-input-card__q">{question.header}</div>
        {question.question ? <div className="tool-input-card__sub">{question.question}</div> : null}

        {question.options !== null ? (
          <div className="tool-input-card__options" role="listbox" aria-label={question.header}>
            {question.options.map((option) => {
              const isSelected = selected === option.label;
              return (
                <button
                  key={`${question.id}-${option.label}`}
                  type="button"
                  className={`tool-input-option${isSelected ? " tool-input-option--selected" : ""}`}
                  onClick={() => setSingleAnswer(option.label)}
                  role="option"
                  aria-selected={isSelected ? "true" : "false"}
                >
                  <span className={`tool-input-option__box${isSelected ? " tool-input-option__box--selected" : ""}`} />
                  <span className="tool-input-option__label">{option.label}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="tool-input-card__input">
            <input
              className="tool-input-card__text"
              type={question.isSecret ? (revealSecret ? "text" : "password") : "text"}
              value={readSingleAnswer(answers, question.id)}
              onChange={(event) => setSingleAnswer(event.target.value)}
              placeholder={question.isSecret ? "Enter secret value" : "Enter value"}
            />
            {question.isSecret ? (
              <button
                type="button"
                className="tool-input-card__reveal"
                aria-label={revealSecret ? "Hide value" : "Reveal value"}
                onClick={() => setRevealSecret((v) => !v)}
              >
                <SessionIcon name="eye" size={14} />
              </button>
            ) : null}
          </div>
        )}

        {showOtherDetail ? (
          <input
            className="tool-input-card__text"
            type="text"
            value={otherDetail}
            onChange={(event) => setOtherDetail(event.target.value)}
            placeholder="Describe the execution environment..."
          />
        ) : null}

        {validationError ? <div className="tool-input-card__error">{validationError}</div> : null}

        <div className="tool-input-card__footer">
          <button type="button" className="tool-input-card__btn" onClick={onCancel}>
            <span>Cancel</span>
            <Keycap label="Esc" size="md" />
          </button>
          <button type="button" className="tool-input-card__btn tool-input-card__btn--strong" disabled={!canSubmit} onClick={submit}>
            <span>Submit</span>
            <span className="keycap keycap--icon" aria-hidden="true">
              <SessionIcon name="corner-down-left" size={10} />
            </span>
          </button>
        </div>
        {approval.error ? <p className="error">{approval.error}</p> : null}
      </section>
    );
  }

  return (
    <section className="tool-input-wizard">
      <div className="tool-input-wizard__header">
        <div className="tool-input-wizard__header-left">
          <SessionIcon name="circle-help" size={14} />
          <span className="tool-input-wizard__title">Input required</span>
        </div>
        <span className="tool-input-wizard__counter">
          {index + 1} / {total}
        </span>
      </div>

      <div className="tool-input-wizard__body">
        <div className="tool-input-wizard__question-row">
          <div className="tool-input-wizard__question-left">
            <span className="tool-input-wizard__question-header">{question.header}</span>
            <span className="tool-input-wizard__question-id">{question.id}</span>
          </div>
          <span className="tool-input-wizard__required">required</span>
        </div>

        {question.options !== null ? (
          <div className="tool-input-wizard__options" role="listbox" aria-label={question.header}>
            {question.options.map((option) => {
              const selected = selectedLabel === option.label;
              return (
                <button
                  key={`${question.id}-${option.label}`}
                  type="button"
                  className={`tool-input-wizard__option${selected ? " is-selected" : ""}`}
                  onClick={() => setSingleAnswer(option.label)}
                  role="option"
                  aria-selected={selected ? "true" : "false"}
                >
                  <span className="tool-input-wizard__option-left">
                    {selected ? (
                      <SessionIcon name="check-circle" size={14} />
                    ) : (
                      <SessionIcon name="circle" size={14} />
                    )}
                    <span className="tool-input-wizard__option-label">{option.label}</span>
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <input
            className="tool-input-wizard__text-input"
            type={question.isSecret ? "password" : "text"}
            value={readSingleAnswer(answers, question.id)}
            onChange={(event) => setSingleAnswer(event.target.value)}
            placeholder={question.isSecret ? "Enter secret value" : "Enter value"}
          />
        )}

        {question.isOther && selectedLabel === "Other" ? (
          <input
            className="tool-input-wizard__text-input"
            type="text"
            value={(answers[question.id] ?? [])[1] ?? ""}
            onChange={(event) => setOtherDetail(event.target.value)}
            placeholder="Other..."
          />
        ) : null}
      </div>

      <div className="tool-input-wizard__footer">
        <button type="button" className="tool-input-wizard__btn" onClick={onCancel}>
          <span>Cancel</span>
          <Keycap label="Esc" size="md" />
        </button>

        <div className="tool-input-wizard__nav">
          <button
            type="button"
            className="tool-input-wizard__btn"
            disabled={!canGoPrev}
            onClick={() => setIndex((value) => Math.max(0, value - 1))}
          >
            <SessionIcon name="arrow-left" size={14} />
            <Keycap label="Left" size="sm" />
          </button>

          <button
            type="button"
            className="tool-input-wizard__btn"
            disabled={approval.submitting}
            onClick={onNext}
          >
            <span className="tool-input-wizard__btn-strong">{isLast ? "Submit" : "Next"}</span>
            <Keycap label="Right" size="sm" />
            <SessionIcon name="arrow-right" size={14} />
          </button>
        </div>
      </div>

      {validationError ? <p className="error">{validationError}</p> : null}
      {approval.error ? <p className="error">{approval.error}</p> : null}
    </section>
  );
}
