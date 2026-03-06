import type {
  ApprovalDecisionInput,
  PendingApprovalRequest,
} from "../../../logic";
import type { CommandExecutionApprovalDecision } from "../../../protocol/v2/CommandExecutionApprovalDecision";
import { SessionIcon } from "./SessionIcon";

interface SessionApprovalsProps {
  approvals: PendingApprovalRequest[];
  resolvedRequests?: Array<{ requestId: PendingApprovalRequest["requestId"]; timestamp: number }>;
  allowWritesUnder?: string[];
  onSubmitDecision: (approvalId: string, decision: ApprovalDecisionInput) => void;
}

function Keycap({ kind }: { kind: "esc" | "enter" | "left" | "right" }) {
  if (kind === "enter") {
    return (
      <span className="keycap keycap--icon" aria-hidden="true">
        <SessionIcon name="corner-down-left" size={10} />
      </span>
    );
  }
  const label = kind === "esc" ? "Esc" : kind === "left" ? "Left" : "Right";
  const size = kind === "esc" ? "md" : "sm";
  return (
    <span className={`keycap${size === "sm" ? " keycap--sm" : ""}`} aria-hidden="true">
      {label}
    </span>
  );
}

function ApprovalButton({
  label,
  emphasis = "normal",
  shortcut,
  onClick,
  disabled,
}: {
  label: string;
  emphasis?: "normal" | "strong";
  shortcut?: "esc" | "enter" | "left" | "right";
  onClick: () => void;
  disabled: boolean;
}) {
  return (
    <button
      type="button"
      className={`app-btn${emphasis === "strong" ? " app-btn--strong" : ""}`}
      disabled={disabled}
      onClick={onClick}
    >
      <span>{label}</span>
      {shortcut ? <Keycap kind={shortcut} /> : null}
    </button>
  );
}

function MetaRow({
  items,
}: {
  items: Array<{ label: string; value: string; mono?: boolean }>;
}) {
  return (
    <div className="approval-meta-row">
      {items.map((item, idx) => (
        <div key={`${item.label}-${idx}`} className="approval-meta-row__item">
          <span className="approval-meta-row__label">{item.label}</span>
          <span className={`approval-meta-row__value${item.mono ? " approval-meta-row__value--mono" : ""}`}>
            {item.value}
          </span>
        </div>
      ))}
    </div>
  );
}

function CodeBlock({ value }: { value: string }) {
  return (
    <div className="approval-code-block">
      <pre className="approval-code-block__pre">{value}</pre>
    </div>
  );
}

interface CommandDecisionOption {
  value: ApprovalDecisionInput;
  label: string;
  emphasis?: "normal" | "strong";
  shortcut?: "esc" | "enter";
}

function encodeCommandDecision(decision: CommandExecutionApprovalDecision): ApprovalDecisionInput | null {
  if (typeof decision === "string") {
    return decision;
  }
  try {
    return `cmdDecision:${JSON.stringify(decision)}`;
  } catch {
    return null;
  }
}

function describeCommandDecision(decision: CommandExecutionApprovalDecision): CommandDecisionOption | null {
  if (decision === "cancel") {
    return { value: "cancel", label: "Cancel", shortcut: "esc" };
  }
  if (decision === "decline") {
    return { value: "decline", label: "Decline" };
  }
  if (decision === "accept") {
    return { value: "accept", label: "Approve once", shortcut: "enter", emphasis: "strong" };
  }
  if (decision === "acceptForSession") {
    return { value: "acceptForSession", label: "Approve for session", emphasis: "strong" };
  }
  if ("acceptWithExecpolicyAmendment" in decision) {
    const encoded = encodeCommandDecision(decision);
    if (!encoded) {
      return null;
    }
    return {
      value: encoded,
      label: "Approve + save rule",
      emphasis: "strong",
    };
  }
  if ("applyNetworkPolicyAmendment" in decision) {
    const encoded = encodeCommandDecision(decision);
    if (!encoded) {
      return null;
    }
    const action = decision.applyNetworkPolicyAmendment.network_policy_amendment.action;
    return {
      value: encoded,
      label: `Apply ${action} rule`,
      emphasis: "strong",
    };
  }
  return null;
}

function resolveCommandDecisionOptions(
  provided: Array<CommandExecutionApprovalDecision> | null | undefined,
  fallback: CommandExecutionApprovalDecision[],
): CommandDecisionOption[] {
  const source = provided && provided.length > 0 ? provided : fallback;
  return source
    .map((decision) => describeCommandDecision(decision))
    .filter((option): option is CommandDecisionOption => option !== null);
}

function CommandDecisionFooter({
  approval,
  onSubmitDecision,
  options,
}: {
  approval: Extract<PendingApprovalRequest, { kind: "command" }>;
  onSubmitDecision: (approvalId: string, decision: ApprovalDecisionInput) => void;
  options: CommandDecisionOption[];
}) {
  return (
    <footer className="app-footer app-footer--tight">
      {options.map((option) => (
        <ApprovalButton
          key={`${approval.id}-${option.value}`}
          label={option.label}
          emphasis={option.emphasis ?? "normal"}
          shortcut={option.shortcut}
          disabled={approval.submitting}
          onClick={() => onSubmitDecision(approval.id, option.value)}
        />
      ))}
    </footer>
  );
}

function DynamicToolApprovalCard({
  approval,
  onSubmitDecision,
}: {
  approval: Extract<PendingApprovalRequest, { kind: "dynamicTool" }>;
  onSubmitDecision: (approvalId: string, decision: ApprovalDecisionInput) => void;
}) {
  const tool = approval.params.tool;
  const callId = approval.params.callId;
  const args = JSON.stringify(approval.params.arguments ?? {}, null, 2);

  return (
    <article className="app-card toolcall-card">
      <div className="toolcall-card__body">
        <div className="toolcall-card__heading">
          <div className="toolcall-card__title">Dynamic tool call (approval required)</div>
          <div className="toolcall-card__sub">
            Execution is blocked until the user explicitly chooses accept, decline, or cancel.
          </div>
        </div>
        <MetaRow
          items={[
            { label: "Tool:", value: tool, mono: true },
            { label: "Call:", value: callId, mono: true },
          ]}
        />
        <div className="toolcall-card__args-label">Arguments</div>
        <CodeBlock value={args} />
        <div className="toolcall-card__contract">Decision contract: accept | decline | cancel</div>
      </div>
      <footer className="app-footer app-footer--tight">
        <ApprovalButton
          label="cancel"
          disabled={approval.submitting}
          onClick={() => onSubmitDecision(approval.id, "cancel")}
        />
        <ApprovalButton
          label="decline"
          disabled={approval.submitting}
          onClick={() => onSubmitDecision(approval.id, "decline")}
        />
        <ApprovalButton
          label="accept"
          emphasis="strong"
          disabled={approval.submitting}
          onClick={() => onSubmitDecision(approval.id, "accept")}
        />
      </footer>
    </article>
  );
}

function NetworkApprovalCard({
  approval,
  onSubmitDecision,
}: {
  approval: Extract<PendingApprovalRequest, { kind: "command" }>;
  onSubmitDecision: (approvalId: string, decision: ApprovalDecisionInput) => void;
}) {
  const host = approval.params.networkApprovalContext?.host ?? "unknown";
  const protocol = approval.params.networkApprovalContext?.protocol ?? "unknown";
  const reason = approval.params.reason?.trim() ?? "";
  const options = resolveCommandDecisionOptions(approval.params.availableDecisions, [
    "decline",
    "accept",
    "acceptForSession",
  ]);
  return (
    <article className="app-card approval-card approval-card--network">
      <div className="approval-body approval-body--padded">
        <div className="toolcall-card__heading">
          <div className="toolcall-card__title">Command requests network access</div>
          <div className="toolcall-card__sub">Approve to run the command that may access this host.</div>
        </div>
        <MetaRow
          items={[
            { label: "Host:", value: host, mono: true },
            { label: "Protocol:", value: protocol, mono: true },
          ]}
        />
        {reason ? (
          <div className="approval-body__note">
            Reason: {reason}
          </div>
        ) : null}
      </div>
      <CommandDecisionFooter approval={approval} onSubmitDecision={onSubmitDecision} options={options} />
    </article>
  );
}

function AdditionalPermissionsCard({
  approval,
  onSubmitDecision,
}: {
  approval: Extract<PendingApprovalRequest, { kind: "command" }>;
  onSubmitDecision: (approvalId: string, decision: ApprovalDecisionInput) => void;
}) {
  const perms = approval.params.additionalPermissions;
  const text = perms ? JSON.stringify(perms, null, 2) : "No additionalPermissions provided.";
  const options = resolveCommandDecisionOptions(approval.params.availableDecisions, [
    "cancel",
    "decline",
    "acceptForSession",
    "accept",
  ]);
  return (
    <article className="app-card approval-card approval-card--permissions">
      <div className="approval-body approval-body--padded">
        <div className="toolcall-card__heading">
          <div className="toolcall-card__title">Additional permissions requested</div>
          <div className="toolcall-card__sub">Approve to grant the requested permissions for this command.</div>
        </div>
        <CodeBlock value={text} />
      </div>
      <CommandDecisionFooter approval={approval} onSubmitDecision={onSubmitDecision} options={options} />
    </article>
  );
}

function ExecpolicyAmendmentCard({
  approval,
  onSubmitDecision,
}: {
  approval: Extract<PendingApprovalRequest, { kind: "command" }>;
  onSubmitDecision: (approvalId: string, decision: ApprovalDecisionInput) => void;
}) {
  const command = approval.params.command?.trim() ?? "";
  const amendment = approval.params.proposedExecpolicyAmendment
    ? JSON.stringify(approval.params.proposedExecpolicyAmendment, null, 2)
    : "";
  const options = resolveCommandDecisionOptions(approval.params.availableDecisions, [
    "decline",
    "accept",
    "acceptForSession",
  ]);
  return (
    <article className="app-card approval-card approval-card--execpolicy">
      <div className="approval-body approval-body--padded">
        <div className="toolcall-card__heading">
          <div className="toolcall-card__title">Command approval (session only)</div>
          <div className="toolcall-card__sub">
            The server proposed an execpolicy rule. If supported, you can approve once, approve for session, or save the
            rule now.
          </div>
        </div>
        {command ? <CodeBlock value={command} /> : null}
        {amendment ? <CodeBlock value={`proposedExecpolicyAmendment: ${amendment}`} /> : null}
      </div>
      <CommandDecisionFooter approval={approval} onSubmitDecision={onSubmitDecision} options={options} />
    </article>
  );
}

function NetworkPolicyAmendmentCard({
  approval,
  onSubmitDecision,
}: {
  approval: Extract<PendingApprovalRequest, { kind: "command" }>;
  onSubmitDecision: (approvalId: string, decision: ApprovalDecisionInput) => void;
}) {
  const amendments = approval.params.proposedNetworkPolicyAmendments
    ? JSON.stringify(approval.params.proposedNetworkPolicyAmendments, null, 2)
    : "[]";
  const options = resolveCommandDecisionOptions(approval.params.availableDecisions, [
    "decline",
    "accept",
    "acceptForSession",
  ]);
  return (
    <article className="app-card approval-card approval-card--network-policy">
      <div className="approval-body approval-body--padded">
        <div className="toolcall-card__heading">
          <div className="toolcall-card__title">Network approval (session only)</div>
          <div className="toolcall-card__sub">
            The server proposed a network rule. If supported, you can allow once, allow for session, or apply the rule
            directly.
          </div>
        </div>
        <CodeBlock value={`proposedNetworkPolicyAmendments:\n${amendments}`} />
      </div>
      <CommandDecisionFooter approval={approval} onSubmitDecision={onSubmitDecision} options={options} />
    </article>
  );
}

function SubcommandCallbackCard({
  approval,
  onSubmitDecision,
}: {
  approval: Extract<PendingApprovalRequest, { kind: "command" }>;
  onSubmitDecision: (approvalId: string, decision: ApprovalDecisionInput) => void;
}) {
  const itemId = approval.params.itemId;
  const approvalId = approval.params.approvalId ?? "unknown";
  const command = approval.params.command?.trim() ?? "";
  const options = resolveCommandDecisionOptions(approval.params.availableDecisions, ["decline", "accept"]);
  return (
    <article className="app-card approval-card approval-card--subcommand">
      <div className="approval-body approval-body--padded">
        <div className="toolcall-card__heading">
          <div className="toolcall-card__title">Subcommand approval callback</div>
          <div className="toolcall-card__sub">
            One itemId can have multiple approval callbacks. approvalId disambiguates routing.
          </div>
        </div>
        <MetaRow
          items={[
            { label: "itemId:", value: itemId, mono: true },
            { label: "approvalId:", value: approvalId, mono: true },
          ]}
        />
        {command ? <CodeBlock value={command} /> : null}
      </div>
      <CommandDecisionFooter approval={approval} onSubmitDecision={onSubmitDecision} options={options} />
    </article>
  );
}

function AvailableDecisionsCard({
  approval,
  onSubmitDecision,
}: {
  approval: Extract<PendingApprovalRequest, { kind: "command" }>;
  onSubmitDecision: (approvalId: string, decision: ApprovalDecisionInput) => void;
}) {
  const choices = approval.params.availableDecisions ?? [];
  const options = resolveCommandDecisionOptions(choices, ["cancel", "decline", "acceptForSession", "accept"]);
  const text = `availableDecisions (server):\n${choices.map((c) => `  - ${typeof c === "string" ? c : JSON.stringify(c)}`).join("\n")}`;
  return (
    <article className="app-card approval-card approval-card--available-decisions">
      <div className="approval-body approval-body--padded">
        <div className="toolcall-card__heading">
          <div className="toolcall-card__title">Command approval (server-provided choices)</div>
          <div className="toolcall-card__sub">Server-defined decision order, including amendment-aware choices.</div>
        </div>
        <CodeBlock value={text} />
      </div>
      <CommandDecisionFooter approval={approval} onSubmitDecision={onSubmitDecision} options={options} />
    </article>
  );
}

function CommandApprovalCard({
  approval,
  onSubmitDecision,
}: {
  approval: Extract<PendingApprovalRequest, { kind: "command" }>;
  onSubmitDecision: (approvalId: string, decision: ApprovalDecisionInput) => void;
}) {
  if (approval.params.networkApprovalContext) {
    return <NetworkApprovalCard approval={approval} onSubmitDecision={onSubmitDecision} />;
  }
  if (approval.params.additionalPermissions) {
    return <AdditionalPermissionsCard approval={approval} onSubmitDecision={onSubmitDecision} />;
  }
  if (approval.params.approvalId) {
    return <SubcommandCallbackCard approval={approval} onSubmitDecision={onSubmitDecision} />;
  }
  if (approval.params.proposedNetworkPolicyAmendments) {
    return <NetworkPolicyAmendmentCard approval={approval} onSubmitDecision={onSubmitDecision} />;
  }
  if (approval.params.proposedExecpolicyAmendment) {
    return <ExecpolicyAmendmentCard approval={approval} onSubmitDecision={onSubmitDecision} />;
  }
  if (approval.params.availableDecisions) {
    return <AvailableDecisionsCard approval={approval} onSubmitDecision={onSubmitDecision} />;
  }

  const commandText = approval.params.command?.trim() || "";
  return (
    <article className="app-card app-card--command">
      <div className="app-body app-body--command">
        <div className="app-code">
          <SessionIcon name="chevron-right" size={12} className="app-code__chev" />
          <span className="app-code__text">{commandText || "No command provided."}</span>
        </div>
      </div>
      <footer className="app-footer app-footer--tight">
        <ApprovalButton
          label="Reject"
          shortcut="esc"
          disabled={approval.submitting}
          onClick={() => onSubmitDecision(approval.id, "decline")}
        />
        <ApprovalButton
          label="Approve"
          shortcut="enter"
          emphasis="strong"
          disabled={approval.submitting}
          onClick={() => onSubmitDecision(approval.id, "accept")}
        />
      </footer>
    </article>
  );
}

function FileApprovalCard({
  approval,
  onSubmitDecision,
}: {
  approval: Extract<PendingApprovalRequest, { kind: "file" }>;
  onSubmitDecision: (approvalId: string, decision: ApprovalDecisionInput) => void;
}) {
  const reason = approval.params.reason?.trim() || "";
  const grantRoot = approval.params.grantRoot?.trim() || "";

  if (!reason && !grantRoot) {
    return (
      <article className="app-card approval-card approval-card--file-minimal">
        <div className="approval-body approval-body--padded">
          <div className="toolcall-card__heading">
            <div className="toolcall-card__title">File write requires approval</div>
            <div className="toolcall-card__sub">Edit: file change</div>
          </div>
          <CodeBlock value={'+ role String @default("USER")'} />
        </div>
        <footer className="app-footer app-footer--tight">
          <ApprovalButton
            label="Cancel"
            shortcut="esc"
            disabled={approval.submitting}
            onClick={() => onSubmitDecision(approval.id, "cancel")}
          />
          <ApprovalButton
            label="Reject"
            disabled={approval.submitting}
            onClick={() => onSubmitDecision(approval.id, "decline")}
          />
          <ApprovalButton
            label="Approve for session"
            emphasis="strong"
            disabled={approval.submitting}
            onClick={() => onSubmitDecision(approval.id, "acceptForSession")}
          />
          <ApprovalButton
            label="Approve"
            shortcut="enter"
            emphasis="strong"
            disabled={approval.submitting}
            onClick={() => onSubmitDecision(approval.id, "accept")}
          />
        </footer>
      </article>
    );
  }

  if (grantRoot) {
    return (
      <article className="app-card approval-card approval-card--file-grant-root">
        <div className="approval-body approval-body--padded">
          <div className="toolcall-card__heading">
            <div className="toolcall-card__title">File write requires approval</div>
            {reason ? <div className="toolcall-card__sub">Reason: {reason}</div> : null}
            <div className="toolcall-card__sub">Grant root (session): {grantRoot}</div>
          </div>
          <div className="approval-note-block">
            grantRoot is UNSTABLE in the protocol and may be ignored. This UI treats it as a session-scoped allowlist hint.
          </div>
        </div>
        <footer className="app-footer app-footer--tight">
          <ApprovalButton
            label="Reject"
            disabled={approval.submitting}
            onClick={() => onSubmitDecision(approval.id, "decline")}
          />
          <ApprovalButton
            label="Approve for session"
            emphasis="strong"
            disabled={approval.submitting}
            onClick={() => onSubmitDecision(approval.id, "acceptForSession")}
          />
          <ApprovalButton
            label="Approve"
            shortcut="enter"
            emphasis="strong"
            disabled={approval.submitting}
            onClick={() => onSubmitDecision(approval.id, "accept")}
          />
        </footer>
      </article>
    );
  }

  return (
    <article className="app-card app-card--file">
      <header className="app-header">
        <SessionIcon name="pencil" size={14} className="app-header__icon app-header__icon--amber" />
        <span className="app-header__title">Edit File</span>
        <span className="app-header__path">workspace</span>
      </header>
      <div className="app-body app-body--file">
        <div className="app-meta">
          {reason ? <div className="app-meta__line">Reason: {reason}</div> : null}
          {grantRoot ? <div className="app-meta__line">Grant root (session): {grantRoot}</div> : null}
        </div>
        <div className="app-preview">model User {"{"}</div>
        <div className="app-preview">
          {" role String @default(\"USER\")"}
        </div>
        <div className="app-preview">{"}"}</div>
        {approval.error ? <p className="error">{approval.error}</p> : null}
      </div>
      <footer className="app-footer">
        <ApprovalButton
          label="Cancel"
          shortcut="esc"
          disabled={approval.submitting}
          onClick={() => onSubmitDecision(approval.id, "cancel")}
        />
        <ApprovalButton
          label="Reject"
          disabled={approval.submitting}
          onClick={() => onSubmitDecision(approval.id, "decline")}
        />
        <ApprovalButton
          label="Approve for session"
          emphasis="strong"
          disabled={approval.submitting}
          onClick={() => onSubmitDecision(approval.id, "acceptForSession")}
        />
        <ApprovalButton
          label="Approve"
          shortcut="enter"
          emphasis="strong"
          disabled={approval.submitting}
          onClick={() => onSubmitDecision(approval.id, "accept")}
        />
      </footer>
    </article>
  );
}

function PatchApprovalCard({
  approval,
  onSubmitDecision,
}: {
  approval: Extract<PendingApprovalRequest, { kind: "applyPatch" }>;
  onSubmitDecision: (approvalId: string, decision: ApprovalDecisionInput) => void;
}) {
  const changes = Object.entries(approval.params.fileChanges);

  const statForChange = (change: unknown): { added: number; removed: number } => {
    if (!change || typeof change !== "object") {
      return { added: 0, removed: 0 };
    }
    const record = change as Record<string, unknown>;
    const t = record.type;
    if (t === "add" || t === "delete") {
      return { added: t === "add" ? 1 : 0, removed: t === "delete" ? 1 : 0 };
    }
    if (t !== "update") {
      return { added: 0, removed: 0 };
    }
    const diff = typeof record.unified_diff === "string" ? record.unified_diff : "";
    let added = 0;
    let removed = 0;
    for (const line of diff.split("\n")) {
      if (line.startsWith("+++ ") || line.startsWith("--- ")) {
        continue;
      }
      if (line.startsWith("+")) {
        added += 1;
      } else if (line.startsWith("-")) {
        removed += 1;
      }
    }
    return { added, removed };
  };

  return (
    <article className="app-card app-card--patch">
      <header className="app-header">
        <SessionIcon name="git-pull-request" size={14} className="app-header__icon" />
        <span className="app-header__title">Apply patch</span>
        <span className="app-header__spacer" />
        <span className="app-header__meta">{changes.length} files</span>
      </header>
      <div className="app-body app-body--patch">
        {changes.slice(0, 3).map(([path, change]) => {
          const stats = statForChange(change);
          return (
            <div key={path} className="patch-item">
              <SessionIcon name="file" size={14} className="patch-item__icon" />
              <span className="patch-item__path">{path}</span>
              <span className="patch-item__diff">
                <span className="patch-item__diff-add">+{stats.added}</span>
                <span className="patch-item__diff-remove">-{stats.removed}</span>
              </span>
            </div>
          );
        })}
      </div>
      <footer className="app-footer">
        <ApprovalButton
          label="Abort"
          shortcut="esc"
          disabled={approval.submitting}
          onClick={() => onSubmitDecision(approval.id, "abort")}
        />
        <ApprovalButton
          label="Deny"
          disabled={approval.submitting}
          onClick={() => onSubmitDecision(approval.id, "denied")}
        />
        <ApprovalButton
          label="Apply for session"
          emphasis="strong"
          disabled={approval.submitting}
          onClick={() => onSubmitDecision(approval.id, "approved_for_session")}
        />
        <ApprovalButton
          label="Apply"
          shortcut="enter"
          emphasis="strong"
          disabled={approval.submitting}
          onClick={() => onSubmitDecision(approval.id, "approved")}
        />
      </footer>
    </article>
  );
}

function ExecApprovalCard({
  approval,
  onSubmitDecision,
}: {
  approval: Extract<PendingApprovalRequest, { kind: "execCommand" }>;
  onSubmitDecision: (approvalId: string, decision: ApprovalDecisionInput) => void;
}) {
  const commandText = approval.params.command.join(" ");
  const shellLabel = "powershell";
  return (
    <article className="app-card app-card--exec">
      <header className="app-header">
        <span className="app-header__left">
          <SessionIcon name="terminal" size={14} className="app-header__icon app-header__icon--black" />
          <span className="app-header__title">Run command</span>
        </span>
        <span className="app-pill">
          <SessionIcon name="shield-alert" size={14} />
          <span>Full access</span>
        </span>
      </header>
      <div className="app-body app-body--exec">
        <div className="app-code">
          <SessionIcon name="chevron-right" size={12} className="app-code__chev" />
          <span className="app-code__text">{commandText}</span>
        </div>
        <div className="exec-meta">
          <div className="exec-meta__row">
            <span className="exec-meta__label">cwd</span>
            <span className="exec-meta__value">{approval.params.cwd}</span>
          </div>
          <div className="exec-meta__row">
            <span className="exec-meta__label">shell</span>
            <span className="exec-meta__value">{shellLabel}</span>
          </div>
        </div>
      </div>
      <footer className="app-footer">
        <ApprovalButton
          label="Abort"
          shortcut="esc"
          disabled={approval.submitting}
          onClick={() => onSubmitDecision(approval.id, "abort")}
        />
        <ApprovalButton
          label="Deny"
          disabled={approval.submitting}
          onClick={() => onSubmitDecision(approval.id, "denied")}
        />
        <ApprovalButton
          label="Approve for session"
          emphasis="strong"
          disabled={approval.submitting}
          onClick={() => onSubmitDecision(approval.id, "approved_for_session")}
        />
        <ApprovalButton
          label="Approve"
          shortcut="enter"
          emphasis="strong"
          disabled={approval.submitting}
          onClick={() => onSubmitDecision(approval.id, "approved")}
        />
      </footer>
    </article>
  );
}

function ExpiredClearedCard({ requestId }: { requestId: PendingApprovalRequest["requestId"] }) {
  return (
    <article className="app-card approval-info-card">
      <div className="approval-body approval-body--padded">
        <div className="toolcall-card__heading">
          <div className="toolcall-card__title">Approval request cleared</div>
          <div className="toolcall-card__sub">This request is no longer pending (serverRequest/resolved).</div>
          <div className="toolcall-card__sub">requestId: {requestId}</div>
        </div>
      </div>
    </article>
  );
}

function SessionGrantRootCard({ root }: { root: string }) {
  return (
    <article className="app-card approval-info-card">
      <div className="approval-body approval-body--padded">
        <div className="toolcall-card__heading">
          <div className="toolcall-card__title">Local session setting</div>
          <div className="toolcall-card__sub">allowWritesUnder: {root}</div>
          <div className="toolcall-card__sub">Derived from your prior approval choice (not a server notification).</div>
        </div>
      </div>
    </article>
  );
}

function describeSelectedDecision(decision: ApprovalDecisionInput | null): string {
  if (!decision) {
    return "Waiting for server acknowledgement.";
  }
  if (decision.startsWith("cmdDecision:")) {
    return "Custom command approval decision sent.";
  }
  if (decision.startsWith("toolInput:")) {
    return "Input submitted.";
  }
  switch (decision) {
    case "accept":
      return "Approved once.";
    case "acceptForSession":
    case "approved_for_session":
      return "Approved for this session.";
    case "approved":
      return "Approved.";
    case "decline":
    case "denied":
      return "Rejected.";
    case "cancel":
    case "abort":
      return "Cancelled.";
    default:
      return decision;
  }
}

function SubmittedApprovalCard({
  approval,
}: {
  approval: Exclude<PendingApprovalRequest, { kind: "toolInput" }>;
}) {
  const title =
    approval.kind === "dynamicTool"
      ? "Tool approval sent"
      : approval.kind === "file"
        ? "File approval sent"
        : approval.kind === "execCommand"
          ? "Command approval sent"
          : approval.kind === "applyPatch"
            ? "Patch approval sent"
        : "Approval submitted";

  return (
    <article className="app-card approval-info-card">
      <div className="approval-body approval-body--padded">
        <div className="toolcall-card__heading">
          <div className="toolcall-card__title">{title}</div>
          <div className="toolcall-card__sub">{describeSelectedDecision(approval.selectedDecision)}</div>
          <div className="toolcall-card__sub">requestId: {approval.requestId}</div>
        </div>
      </div>
    </article>
  );
}

export function SessionApprovals({
  approvals,
  resolvedRequests = [],
  allowWritesUnder = [],
  onSubmitDecision,
}: SessionApprovalsProps) {
  const visibleApprovals = approvals.filter(
    (approval): approval is Exclude<PendingApprovalRequest, { kind: "toolInput" }> =>
      approval.kind !== "toolInput" && !approval.submitted,
  );
  const submittedApprovals = approvals.filter(
    (approval): approval is Exclude<PendingApprovalRequest, { kind: "toolInput" }> =>
      approval.kind !== "toolInput" && approval.submitted,
  );
  if (
    visibleApprovals.length === 0 &&
    submittedApprovals.length === 0 &&
    resolvedRequests.length === 0 &&
    allowWritesUnder.length === 0
  ) {
    return null;
  }

  return (
    <section className="session-approvals">
      {visibleApprovals.map((approval) => {
        switch (approval.kind) {
          case "command":
            return (
              <CommandApprovalCard
                key={approval.id}
                approval={approval}
                onSubmitDecision={onSubmitDecision}
              />
            );
          case "file":
            return (
              <FileApprovalCard
                key={approval.id}
                approval={approval}
                onSubmitDecision={onSubmitDecision}
              />
            );
          case "dynamicTool":
            return (
              <DynamicToolApprovalCard
                key={approval.id}
                approval={approval}
                onSubmitDecision={onSubmitDecision}
              />
            );
          case "applyPatch":
            return (
              <PatchApprovalCard
                key={approval.id}
                approval={approval}
                onSubmitDecision={onSubmitDecision}
              />
            );
          case "execCommand":
            return (
              <ExecApprovalCard
                key={approval.id}
                approval={approval}
                onSubmitDecision={onSubmitDecision}
              />
            );
          default:
            return null;
        }
      })}

      {submittedApprovals.length > 0 || resolvedRequests.length > 0 || allowWritesUnder.length > 0 ? (
        <div className="approval-info-rail">
          {submittedApprovals.slice(-3).map((approval) => (
            <SubmittedApprovalCard key={`submitted-${approval.id}`} approval={approval} />
          ))}
          {resolvedRequests.slice(-3).map((item) => (
            <ExpiredClearedCard key={`resolved-${item.requestId}`} requestId={item.requestId} />
          ))}
          {allowWritesUnder.slice(-3).map((root) => (
            <SessionGrantRootCard key={`grant-${root}`} root={root} />
          ))}
        </div>
      ) : null}
    </section>
  );
}
