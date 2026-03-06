import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { ReasoningEffort } from "../../../protocol/ReasoningEffort";
import { SessionIcon } from "./SessionIcon";

export type ComposerVariant = "default" | "running" | "pending";

const EFFORT_OPTIONS: Array<{
  value: ReasoningEffort;
  label: string;
  detail: string;
}> = [
  { value: "minimal", label: "Minimal", detail: "Fastest response, least reasoning." },
  { value: "low", label: "Low", detail: "Light reasoning for straightforward tasks." },
  { value: "medium", label: "Medium", detail: "Balanced depth and latency." },
  { value: "high", label: "High", detail: "More deliberate analysis before acting." },
  { value: "xhigh", label: "xhigh", detail: "Maximum depth for complex changes." },
  { value: "none", label: "None", detail: "No deliberate reasoning budget." },
];

interface SessionComposerProps {
  ready: boolean;
  running: boolean;
  variant?: ComposerVariant;
  promptDraft: string;
  modelDraft: string | null;
  modelOptions: Array<{ model: string; displayName: string }>;
  effortValue: ReasoningEffort | null;
  effortLabel: string;
  modeLabel: string;
  cwdLabel: string;
  permissionMode: "default" | "full";
  pendingContent?: ReactNode;
  onPromptChange: (prompt: string) => void;
  onPromptKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  onInsertPromptToken: (token: string) => void;
  onSend: () => void;
  onStop: () => void;
  onSelectMode: (mode: "default" | "plan") => void;
  onModelInput: (model: string) => void;
  onSelectEffort: (effort: ReasoningEffort) => void;
  onPermissionChange: (mode: "default" | "full") => void;
  onOpenVoiceInputHelp: () => void;
}

export function SessionComposer({
  ready,
  running: _running,
  variant = "default",
  promptDraft,
  modelDraft,
  modelOptions,
  effortValue,
  effortLabel,
  modeLabel,
  cwdLabel,
  permissionMode,
  pendingContent,
  onPromptChange,
  onPromptKeyDown,
  onInsertPromptToken,
  onSend,
  onStop,
  onSelectMode,
  onModelInput,
  onSelectEffort,
  onPermissionChange,
  onOpenVoiceInputHelp,
}: SessionComposerProps) {
  const selectedModel = useMemo(
    () => modelOptions.find((option) => option.model === modelDraft) ?? null,
    [modelDraft, modelOptions],
  );
  const modelLabel = selectedModel?.displayName ?? modelDraft ?? "anthropic:claude-3.5-sonnet";
  const modelTitle = selectedModel
    ? `${selectedModel.displayName} (${selectedModel.model})`
    : modelLabel;
  const [openPopover, setOpenPopover] = useState<null | "mode" | "model" | "effort" | "permissions">(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const isPending = variant === "pending";
  const disableInteractive = !ready || isPending;

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const node = rootRef.current;
      if (!node) {
        return;
      }
      if (event.target instanceof Node && node.contains(event.target)) {
        return;
      }
      setOpenPopover(null);
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    return () => window.removeEventListener("pointerdown", onPointerDown, true);
  }, []);

  const placeholder =
    isPending
      ? "Respond above to continue this turn"
      : variant === "running"
      ? "Type to steer the AI..."
      : "Ask Codex anything, @ to add files, / for commands";

  return (
    <footer className="session-composer" ref={rootRef}>
      {isPending && pendingContent ? (
        <div className="session-composer__pending">{pendingContent}</div>
      ) : null}

      <div className={`compose-box${isPending ? " compose-box--blocked" : ""}`}>
        <textarea
          ref={textareaRef}
          className="compose-box__prompt"
          value={promptDraft}
          placeholder={placeholder}
          disabled={disableInteractive}
          onChange={(event) => onPromptChange(event.target.value)}
          onKeyDown={onPromptKeyDown}
        />
        <div className="compose-box__actions">
          <div className="compose-box__left">
            <button
              type="button"
              className="icon-btn icon-btn--composer"
              disabled={disableInteractive}
              onClick={() => {
                onInsertPromptToken("@");
                requestAnimationFrame(() => {
                  textareaRef.current?.focus();
                });
              }}
              aria-label="Insert file reference token"
            >
              <SessionIcon name="plus" size={16} />
            </button>
            <div className="popover-anchor">
              <button
                type="button"
                className="pill-btn"
                disabled={disableInteractive}
                onClick={() => setOpenPopover((prev) => (prev === "mode" ? null : "mode"))}
                aria-expanded={openPopover === "mode" ? "true" : "false"}
              >
                <span className="pill-btn__icon"><SessionIcon name="code" size={14} /></span>
                <span>{modeLabel}</span>
                <span className="pill-btn__icon"><SessionIcon name="chevron-down" size={14} /></span>
              </button>
              {openPopover === "mode" ? (
                <div className="popover popover--mode" role="menu">
                  <button
                    type="button"
                    className={`popover-item${modeLabel !== "Plan" ? " is-selected" : ""}`}
                    onClick={() => {
                      onSelectMode("default");
                      setOpenPopover(null);
                    }}
                  >
                    <SessionIcon name="code" size={16} className="popover-item__icon" />
                    <span className="popover-item__content">
                      <span className="popover-item__label">Code</span>
                      <span className="popover-item__detail">Run tools and make changes.</span>
                    </span>
                    {modeLabel !== "Plan" ? <SessionIcon name="check" size={16} className="popover-item__check" /> : null}
                  </button>
                  <button
                    type="button"
                    className={`popover-item${modeLabel === "Plan" ? " is-selected" : ""}`}
                    onClick={() => {
                      onSelectMode("plan");
                      setOpenPopover(null);
                    }}
                  >
                    <SessionIcon name="notebook-pen" size={16} className="popover-item__icon popover-item__icon--muted" />
                    <span className="popover-item__content">
                      <span className="popover-item__label popover-item__label--normal">Plan</span>
                      <span className="popover-item__detail">Clarify and plan before acting.</span>
                    </span>
                    {modeLabel === "Plan" ? <SessionIcon name="check" size={16} className="popover-item__check" /> : <span className="popover-item__spacer" />}
                  </button>
                </div>
              ) : null}
            </div>
            <div className="popover-anchor">
              <button
                type="button"
                className="menu-link"
                title={modelTitle}
                disabled={disableInteractive}
                onClick={() => setOpenPopover((prev) => (prev === "model" ? null : "model"))}
                aria-expanded={openPopover === "model" ? "true" : "false"}
              >
                <span className="menu-link__label">{modelLabel}</span>
                <SessionIcon name="chevron-down" size={14} />
              </button>
              {openPopover === "model" ? (
                <div className="popover popover--model" role="menu">
                  {modelOptions.map((option) => {
                    const selected = modelDraft === option.model;
                    return (
                      <button
                        key={option.model}
                        type="button"
                        className={`popover-item${selected ? " is-selected" : ""}`}
                        onClick={() => {
                          onModelInput(option.model);
                          setOpenPopover(null);
                        }}
                      >
                        <span className="popover-item__content">
                          <span className="popover-item__label popover-item__label--normal">
                            {option.displayName}
                          </span>
                          <span className="popover-item__detail">{option.model}</span>
                        </span>
                        {selected ? (
                          <SessionIcon name="check" size={16} className="popover-item__check" />
                        ) : (
                          <span className="popover-item__spacer" />
                        )}
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>
            <div className="popover-anchor">
              <button
                type="button"
                className="menu-link"
                disabled={disableInteractive}
                onClick={() => setOpenPopover((prev) => (prev === "effort" ? null : "effort"))}
                aria-expanded={openPopover === "effort" ? "true" : "false"}
              >
              <span className="menu-link__label">{effortLabel}</span>
              <SessionIcon name="chevron-down" size={14} />
              </button>
              {openPopover === "effort" ? (
                <div className="popover popover--effort" role="menu">
                  {EFFORT_OPTIONS.map((option) => {
                    const selected = option.value === (effortValue ?? "medium");
                    return (
                      <button
                        key={option.value}
                        type="button"
                        className={`popover-item${selected ? " is-selected" : ""}`}
                        onClick={() => {
                          onSelectEffort(option.value);
                          setOpenPopover(null);
                        }}
                      >
                        <span className="popover-item__content">
                          <span className="popover-item__label popover-item__label--normal">
                            {option.label}
                          </span>
                          <span className="popover-item__detail">{option.detail}</span>
                        </span>
                        {selected ? (
                          <SessionIcon name="check" size={16} className="popover-item__check" />
                        ) : (
                          <span className="popover-item__spacer" />
                        )}
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>
          </div>
          <div className="compose-box__right">
            {variant === "running" ? (
              <button type="button" className="stop-btn" aria-label="Stop" onClick={onStop}>
                <span className="stop-btn__icon" aria-hidden="true" />
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className="icon-btn icon-btn--composer"
                  disabled={disableInteractive}
                  onClick={() => setOpenPopover((prev) => (prev === "permissions" ? null : "permissions"))}
                >
                  <SessionIcon name="lock" size={16} />
                </button>
                <button
                  type="button"
                  className="icon-btn icon-btn--composer"
                  disabled={disableInteractive}
                  onClick={onOpenVoiceInputHelp}
                  aria-label="Voice input status"
                >
                  <SessionIcon name="mic" size={16} />
                </button>
                <button
                  type="button"
                  className="send-btn"
                  disabled={!ready || promptDraft.trim().length === 0 || isPending}
                  onClick={onSend}
                >
                  <SessionIcon name="arrow-up" size={16} />
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="compose-status">
        <div className="popover-anchor popover-anchor--status">
          <div
            className="compose-status__left"
            role="button"
            tabIndex={isPending ? -1 : 0}
            aria-disabled={isPending ? "true" : undefined}
            onClick={() => {
              if (isPending) {
                return;
              }
              setOpenPopover((prev) => (prev === "permissions" ? null : "permissions"));
            }}
            onKeyDown={(event) => {
              if (isPending) {
                return;
              }
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                setOpenPopover((prev) => (prev === "permissions" ? null : "permissions"));
              }
            }}
            aria-expanded={openPopover === "permissions" ? "true" : "false"}
          >
            <SessionIcon name="shield-alert" size={14} />
            <span>{permissionMode === "full" ? "Full access" : "Default permissions"}</span>
            <SessionIcon name="chevron-down" size={14} />
          </div>
          {openPopover === "permissions" ? (
            <div className="popover popover--permissions" role="menu">
              <button
                type="button"
                className={`popover-item${permissionMode === "default" ? " is-selected" : ""}`}
                onClick={() => {
                  onPermissionChange("default");
                  setOpenPopover(null);
                }}
              >
                <SessionIcon name="shield-alert" size={16} className="popover-item__icon" />
                <span className="popover-item__label popover-item__label--normal">Default permissions</span>
                {permissionMode === "default" ? (
                  <SessionIcon name="check" size={16} className="popover-item__check" />
                ) : (
                  <span className="popover-item__spacer" />
                )}
              </button>
              <button
                type="button"
                className={`popover-item${permissionMode === "full" ? " is-selected" : ""}`}
                onClick={() => {
                  onPermissionChange("full");
                  setOpenPopover(null);
                }}
              >
                <SessionIcon name="shield-alert" size={16} className="popover-item__icon" />
                <span className="popover-item__label">Full access</span>
                {permissionMode === "full" ? (
                  <SessionIcon name="check" size={16} className="popover-item__check" />
                ) : (
                  <span className="popover-item__spacer" />
                )}
              </button>
            </div>
          ) : null}
        </div>
        <div className="compose-status__right">
          <SessionIcon name="git-branch" size={14} />
          <span>{cwdLabel}</span>
        </div>
      </div>
    </footer>
  );
}

