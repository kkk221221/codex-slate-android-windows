import { SessionIcon } from "./SessionIcon";

export function DeprecationNoticeCard({
  summary,
  details,
  onDismiss,
}: {
  summary: string;
  details: string;
  onDismiss?: () => void;
}) {
  return (
    <article className="app-card system-card">
      <div className="approval-body approval-body--padded">
        <div className="toolcall-card__title">Deprecation notice</div>
        <div className="toolcall-card__sub">summary: {summary}</div>
        <div className="toolcall-card__sub">details: {details}</div>
      </div>
      {onDismiss ? (
        <footer className="app-footer app-footer--tight">
          <button type="button" className="tool-input-card__btn tool-input-card__btn--strong" onClick={onDismiss}>
            Got it
          </button>
        </footer>
      ) : null}
    </article>
  );
}

export function ConfigWarningCard({
  summary,
  path,
  range,
  onDismiss,
}: {
  summary: string;
  path: string;
  range: string;
  onDismiss?: () => void;
}) {
  return (
    <article className="app-card system-card">
      <div className="approval-body approval-body--padded">
        <div className="toolcall-card__title">Config warning</div>
        <div className="toolcall-card__sub">summary: {summary}</div>
        <div className="toolcall-card__sub">path: {path}</div>
        <div className="toolcall-card__sub">range: {range}</div>
      </div>
      {onDismiss ? (
        <footer className="app-footer app-footer--tight">
          <button type="button" className="tool-input-card__btn tool-input-card__btn--strong" onClick={onDismiss}>
            Dismiss
          </button>
        </footer>
      ) : null}
    </article>
  );
}

export function McpOauthInProgressCard({ name, authorizationUrl }: { name: string; authorizationUrl: string }) {
  return (
    <article className="app-card system-card">
      <div className="approval-body approval-body--padded">
        <div className="toolcall-card__title">MCP OAuth login</div>
        <div className="toolcall-card__sub">name: {name}</div>
        <div className="toolcall-card__sub">
          authorizationUrl: {authorizationUrl}
          <br />
          Action: openExternal(authorizationUrl)
          <br />
          Waiting for mcpServer/oauthLogin/completed...
        </div>
      </div>
    </article>
  );
}

export function McpOauthCompletedCard({
  name,
  success,
  error,
  onDone,
}: {
  name: string;
  success: boolean;
  error: string | null;
  onDone?: () => void;
}) {
  return (
    <article className="app-card system-card">
      <div className="approval-body approval-body--padded">
        <div className="toolcall-card__title">MCP OAuth login</div>
        <div className="toolcall-card__sub">name: {name}</div>
        <div className="toolcall-card__sub">success: {success ? "true" : "false"}</div>
        {!success ? <div className="toolcall-card__sub">error: {error ?? "unknown_error"}</div> : null}
      </div>
      {onDone ? (
        <footer className="app-footer app-footer--tight">
          <button type="button" className="tool-input-card__btn tool-input-card__btn--strong" onClick={onDone}>
            Done
          </button>
        </footer>
      ) : null}
    </article>
  );
}

export function ModelReroutedCard({
  fromModel,
  toModel,
  reason,
  onStop,
  onContinue,
  onDismiss,
}: {
  fromModel: string;
  toModel: string;
  reason: string;
  onStop?: () => void;
  onContinue?: () => void;
  onDismiss?: () => void;
}) {
  return (
    <article className="app-card system-card">
      <div className="approval-body approval-body--padded">
        <div className="toolcall-card__title">Model rerouted</div>
        <div className="toolcall-card__sub">fromModel: {fromModel}</div>
        <div className="toolcall-card__sub">toModel: {toModel}</div>
        <div className="toolcall-card__sub">
          reason: {reason}
          <br />
          Server notification: model/rerouted cannot be reverted by the client.
          <br />
          Stop = call turn/interrupt for the active turn.
        </div>
      </div>
      {onStop || onContinue || onDismiss ? (
        <footer className="app-footer app-footer--tight">
          {onStop ? (
            <button type="button" className="tool-input-card__btn" onClick={onStop}>
              Stop
            </button>
          ) : null}
          {onContinue ? (
            <button type="button" className="tool-input-card__btn tool-input-card__btn--strong" onClick={onContinue}>
              Continue
            </button>
          ) : null}
          {!onContinue && onDismiss ? (
            <button type="button" className="tool-input-card__btn tool-input-card__btn--strong" onClick={onDismiss}>
              Dismiss
            </button>
          ) : null}
        </footer>
      ) : null}
    </article>
  );
}

export function ConfirmModelChangeCard({
  fromModel,
  toModel,
  onCancel,
  onConfirm,
}: {
  fromModel: string;
  toModel: string;
  onCancel?: () => void;
  onConfirm?: () => void;
}) {
  return (
    <article className="app-card system-card">
      <div className="approval-body approval-body--padded">
        <div className="toolcall-card__title">Confirm model change</div>
        <div className="toolcall-card__sub">From: {fromModel}</div>
        <div className="toolcall-card__sub">
          To: {toModel}
          <br />
          Client-side: on confirm, next turn will call turn/start with model={toModel} (and persist until changed).
        </div>
      </div>
      {onCancel && onConfirm ? (
        <footer className="app-footer app-footer--tight">
          <button type="button" className="tool-input-card__btn" onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className="tool-input-card__btn tool-input-card__btn--strong" onClick={onConfirm}>
            Confirm
          </button>
        </footer>
      ) : null}
    </article>
  );
}

export function ConfirmStopTurnCard({
  threadId,
  turnId,
  onKeepRunning,
  onStop,
}: {
  threadId: string;
  turnId: string;
  onKeepRunning?: () => void;
  onStop?: () => void;
}) {
  return (
    <article className="app-card system-card">
      <div className="approval-body approval-body--padded">
        <div className="toolcall-card__title">Stop running?</div>
        <div className="toolcall-card__sub">
          This will call turn/interrupt {"{threadId, turnId}"}. The request returns {"{}"} and the turn finishes with
          status: interrupted.
        </div>
        <div className="toolcall-card__sub">
          threadId: {threadId}
          <br />
          turnId: {turnId}
        </div>
      </div>
      {onKeepRunning && onStop ? (
        <footer className="app-footer app-footer--tight">
          <button type="button" className="tool-input-card__btn" onClick={onKeepRunning}>
            Keep running
          </button>
          <button type="button" className="tool-input-card__btn tool-input-card__btn--strong" onClick={onStop}>
            Stop
          </button>
        </footer>
      ) : null}
    </article>
  );
}

export function ConfirmThreadArchiveCard({
  onCancel,
  onConfirm,
}: {
  onCancel?: () => void;
  onConfirm?: () => void;
}) {
  return (
    <article className="app-card system-card">
      <div className="approval-body approval-body--padded">
        <div className="toolcall-card__title">Confirm action</div>
        <div className="toolcall-card__sub">This will archive the thread (thread/archive).</div>
        <div className="toolcall-card__sub">
          Server emits: thread/archived.
          <br />
          Note: thread/unsubscribe is separate.
          <br />
          thread/closed is emitted only when the last subscriber disconnects.
        </div>
      </div>
      {onCancel && onConfirm ? (
        <footer className="app-footer app-footer--tight">
          <button type="button" className="tool-input-card__btn" onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className="tool-input-card__btn tool-input-card__btn--strong" onClick={onConfirm}>
            Confirm
          </button>
        </footer>
      ) : null}
    </article>
  );
}

export function BannerPill({ text, tone }: { text: string; tone: "ok" | "warn" | "error" }) {
  return (
    <span className={`system-pill system-pill--${tone}`}>
      <SessionIcon name={tone === "ok" ? "check" : "shield-alert"} size={12} />
      <span>{text}</span>
    </span>
  );
}
