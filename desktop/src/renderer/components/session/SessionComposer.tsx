import type { KeyboardEvent } from "react";
import type { ReasoningEffort } from "../../../protocol/ReasoningEffort";

interface SessionComposerProps {
  ready: boolean;
  running: boolean;
  promptDraft: string;
  modelDraft: string | null;
  effortDraft: ReasoningEffort | null;
  modeLabel: string;
  cwdLabel: string;
  onPromptChange: (prompt: string) => void;
  onPromptKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  onSend: () => void;
  onStop: () => void;
  onCycleMode: () => void;
  onModelInput: (model: string) => void;
  onCycleEffort: () => void;
}

export function SessionComposer({
  ready,
  running,
  promptDraft,
  modelDraft,
  effortDraft,
  modeLabel,
  cwdLabel,
  onPromptChange,
  onPromptKeyDown,
  onSend,
  onStop,
  onCycleMode,
  onModelInput,
  onCycleEffort,
}: SessionComposerProps) {
  return (
    <footer className="session-composer">
      <div className="compose-box">
        <textarea
          className="compose-box__prompt"
          value={promptDraft}
          placeholder="Ask Codex anything, @ to add files, / for commands"
          disabled={!ready || running}
          onChange={(event) => onPromptChange(event.target.value)}
          onKeyDown={onPromptKeyDown}
        />
        <div className="compose-box__actions">
          <div className="compose-box__left">
            <button type="button" className="icon-btn">
              plus
            </button>
            <button type="button" className="pill-btn" onClick={onCycleMode}>
              <span className="pill-btn__icon">code</span>
              <span>{modeLabel}</span>
              <span className="pill-btn__icon">chevron-down</span>
            </button>
            <label className="inline-input">
              <span className="inline-input__label">Model</span>
              <input
                value={modelDraft ?? ""}
                placeholder="vendor:model"
                onChange={(event) => onModelInput(event.target.value)}
              />
            </label>
            <button type="button" className="inline-text-btn" onClick={onCycleEffort}>
              {effortDraft ?? "Medium"} chevron-down
            </button>
          </div>
          <div className="compose-box__right">
            <button type="button" className="icon-btn">
              lock
            </button>
            <button type="button" className="icon-btn">
              mic
            </button>
            <button
              type="button"
              className="send-btn"
              disabled={!ready || running || promptDraft.trim().length === 0}
              onClick={onSend}
            >
              arrow-up
            </button>
            <button
              type="button"
              className="icon-btn"
              disabled={!running}
              onClick={onStop}
            >
              stop
            </button>
          </div>
        </div>
      </div>

      <div className="compose-status">
        <div className="compose-status__left">
          <span>shield-alert</span>
          <span>Full access</span>
          <span>chevron-down</span>
        </div>
        <div className="compose-status__right">
          <span>git-branch</span>
          <span>{cwdLabel}</span>
        </div>
      </div>
    </footer>
  );
}

