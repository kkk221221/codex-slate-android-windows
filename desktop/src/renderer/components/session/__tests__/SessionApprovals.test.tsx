import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { PendingApprovalRequest } from "../../../../logic";
import { SessionApprovals } from "../SessionApprovals";

function makeCommandApproval(
  partial: Partial<Extract<PendingApprovalRequest, { kind: "command" }>> = {},
): Extract<PendingApprovalRequest, { kind: "command" }> {
  return {
    kind: "command",
    id: partial.id ?? "approval-1",
    requestId: partial.requestId ?? "req-1",
    threadId: partial.threadId ?? "thread-1",
    turnId: partial.turnId ?? "turn-1",
    itemId: partial.itemId ?? "item-1",
    createdAt: partial.createdAt ?? 1,
    submitting: partial.submitting ?? false,
    submitted: partial.submitted ?? false,
    error: partial.error ?? null,
    selectedDecision: partial.selectedDecision ?? null,
    params: {
      threadId: "thread-1",
      turnId: "turn-1",
      itemId: "item-1",
      command: "npm test",
      cwd: "D:/github/codex",
      ...(partial.params ?? {}),
    },
  };
}

describe("session approvals", () => {
  it("moves submitted approvals into the info rail instead of keeping the action card visible", () => {
    render(
      <SessionApprovals
        approvals={[
          makeCommandApproval({
            id: "approval-submitted",
            requestId: "req-submitted",
            submitted: true,
            selectedDecision: "acceptForSession",
          }),
        ]}
        onSubmitDecision={vi.fn()}
      />,
    );

    expect(screen.getByText("Approval submitted")).toBeInTheDocument();
    expect(screen.getByText("Approved for this session.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Approve" })).not.toBeInTheDocument();
  });

  it("renders execpolicy amendment approval as a real action", () => {
    render(
      <SessionApprovals
        approvals={[
          makeCommandApproval({
            params: {
              threadId: "thread-1",
              turnId: "turn-1",
              itemId: "item-1",
              command: "npm install next-auth",
              proposedExecpolicyAmendment: ["npm", "install", "*"] ,
              availableDecisions: [
                "decline",
                { acceptWithExecpolicyAmendment: { execpolicy_amendment: ["npm", "install", "*"] } },
                "acceptForSession",
              ],
            },
          }),
        ]}
        onSubmitDecision={vi.fn()}
      />,
    );

    expect(screen.getByText("Approve + save rule")).toBeInTheDocument();
    expect(screen.queryByText(/not implemented/i)).not.toBeInTheDocument();
  });

  it("renders network policy amendment actions from server-provided decisions", () => {
    render(
      <SessionApprovals
        approvals={[
          makeCommandApproval({
            params: {
              threadId: "thread-1",
              turnId: "turn-1",
              itemId: "item-1",
              command: "curl https://api.example.com",
              proposedNetworkPolicyAmendments: [{ host: "api.example.com", action: "allow" }],
              availableDecisions: [
                "decline",
                { applyNetworkPolicyAmendment: { network_policy_amendment: { host: "api.example.com", action: "allow" } } },
                "accept",
              ],
            },
          }),
        ]}
        onSubmitDecision={vi.fn()}
      />,
    );

    expect(screen.getByText("Apply allow rule")).toBeInTheDocument();
    expect(screen.getByText("Approve once")).toBeInTheDocument();
  });
});
