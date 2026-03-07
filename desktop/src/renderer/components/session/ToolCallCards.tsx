import type { ReactNode } from "react";
import { SessionIcon } from "./SessionIcon";

function CodeBlock({ children, rounded = false }: { children: ReactNode; rounded?: boolean }) {
  return (
    <div className={`approval-code-block${rounded ? " approval-code-block--rounded" : ""}`}>
      <pre className="approval-code-block__pre">{children}</pre>
    </div>
  );
}

export function DynamicToolCallInProgressCard({
  tool,
  callId,
  args,
}: {
  tool: string;
  callId: string;
  args: string;
}) {
  return (
    <article className="app-card">
      <div className="approval-body approval-body--padded">
        <div className="toolcall-card__heading">
          <div className="toolcall-card__title">Dynamic tool call</div>
          <div className="toolcall-card__sub">status: inProgress</div>
        </div>
        <div className="approval-meta-row">
          <span className="approval-meta-row__label">tool:</span>
          <span className="approval-meta-row__value approval-meta-row__value--mono">{tool}</span>
          <span className="approval-meta-row__label">callId:</span>
          <span className="approval-meta-row__value approval-meta-row__value--mono">{callId}</span>
        </div>
        <CodeBlock>{args}</CodeBlock>
      </div>
      <footer className="app-footer app-footer--tight">
        <span className="toolcall-card__sub">Waiting for client response...</span>
      </footer>
    </article>
  );
}

export function DynamicToolCallCompletedCard({
  title,
  subtitle,
  output,
  onDone,
}: {
  title: string;
  subtitle: string;
  output: string;
  onDone?: () => void;
}) {
  return (
    <article className="app-card">
      <div className="approval-body approval-body--padded">
        <div className="toolcall-card__heading">
          <div className="toolcall-card__title">{title}</div>
          <div className="toolcall-card__sub">{subtitle}</div>
        </div>
        <CodeBlock>{output}</CodeBlock>
      </div>
      {onDone ? (
        <footer className="app-footer app-footer--tight">
          <span className="app-header__spacer" />
          <button type="button" className="tool-input-card__btn tool-input-card__btn--strong" onClick={onDone}>
            Done
          </button>
        </footer>
      ) : null}
    </article>
  );
}

export function DangerousOpenExternalAutoCard({
  url,
  onDone,
}: {
  url: string;
  onDone?: () => void;
}) {
  return (
    <article className="app-card">
      <div className="approval-body approval-body--padded">
        <div className="toolcall-card__heading">
          <div className="toolcall-card__title">Open external link (auto)</div>
          <div className="toolcall-card__sub">This client opens the URL automatically (desktop.openExternal).</div>
        </div>
        <CodeBlock>{`url: ${url}`}</CodeBlock>
      </div>
      <footer className="app-footer app-footer--tight">
        <span className="toolcall-card__sub">Status: auto-handled by client</span>
        {onDone ? (
          <>
            <span className="app-header__spacer" />
            <button type="button" className="tool-input-card__btn tool-input-card__btn--strong" onClick={onDone}>
              Done
            </button>
          </>
        ) : null}
      </footer>
    </article>
  );
}

export function ChatGptAuthRefreshAutoCard({
  chatgptAccountId = null,
  planType = null,
  detail = null,
  status = "completed",
  onDone,
}: {
  chatgptAccountId?: string | null;
  planType?: string | null;
  detail?: string | null;
  status?: "completed" | "failed";
  onDone?: () => void;
}) {
  return (
    <article className="app-card">
      <div className="approval-body approval-body--padded">
        <div className="toolcall-card__heading">
          <div className="toolcall-card__title">Refreshing ChatGPT auth tokens</div>
          <div className="toolcall-card__sub">
            Server requested token refresh (reason: unauthorized). This client responds automatically.
          </div>
          <div className="toolcall-card__sub">No user action required unless login is separately requested.</div>
          {chatgptAccountId ? <div className="toolcall-card__sub">workspace: {chatgptAccountId}</div> : null}
          {planType ? <div className="toolcall-card__sub">plan: {planType}</div> : null}
          {detail ? <div className="toolcall-card__sub">detail: {detail}</div> : null}
        </div>
      </div>
      <footer className="app-footer app-footer--tight">
        <span className="toolcall-card__sub">
          Status: {status === "failed" ? "refresh failed" : "auto-handled"}
        </span>
        <span className="app-header__spacer" />
        {status === "failed" ? (
          <SessionIcon name="circle-x" size={14} className="app-header__icon" />
        ) : (
          <SessionIcon name="check" size={14} className="app-header__icon" />
        )}
        {onDone ? (
          <button type="button" className="tool-input-card__btn tool-input-card__btn--strong" onClick={onDone}>
            Done
          </button>
        ) : null}
      </footer>
    </article>
  );
}
