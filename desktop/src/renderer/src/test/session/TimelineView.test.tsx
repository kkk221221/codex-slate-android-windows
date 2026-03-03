import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { INITIAL_APP_STATE, type SessionState } from "../../state/appTypes";
import { TimelineView } from "../../ui/session/TimelineView";

function createSession(overrides: Partial<SessionState>): SessionState {
  return {
    ...INITIAL_APP_STATE.session,
    ...overrides,
  };
}

describe("TimelineView", () => {
  it("renders transcript, tool event, and approval entries in a single timeline", () => {
    const session = createSession({
      transcript: [
        {
          id: "msg-1",
          timestamp: 100,
          role: "assistant",
          markdown: "assistant output",
        },
      ],
      toolEvents: [
        {
          id: "tool-1",
          timestamp: 200,
          kind: "itemCompleted",
          threadId: "thread-1",
          turnId: "turn-1",
          itemId: "item-1",
          title: "tool completed",
          detail: "tool detail",
        },
      ],
      approvals: [
        {
          id: "approval-1",
          kind: "command",
          createdAt: 300,
          requestId: "request-1",
          threadId: "thread-1",
          turnId: "turn-1",
          itemId: "item-1",
          submitting: false,
          submitted: false,
          error: null,
          selectedDecision: null,
          params: {
            threadId: "thread-1",
            turnId: "turn-1",
            itemId: "item-1",
            command: "git status",
            cwd: "D:/github/codex",
            reason: "need approval",
          },
        },
      ],
    });

    render(<TimelineView session={session} onSubmitApproval={() => {}} />);

    expect(screen.getByText("assistant")).toBeInTheDocument();
    expect(screen.getByText("itemCompleted: tool completed")).toBeInTheDocument();
    expect(screen.getByText("Command approval (queued)")).toBeInTheDocument();
  });

  it("submits approval decision from timeline action button", () => {
    const onSubmitApproval = vi.fn();
    const session = createSession({
      approvals: [
        {
          id: "approval-1",
          kind: "command",
          createdAt: 300,
          requestId: "request-1",
          threadId: "thread-1",
          turnId: "turn-1",
          itemId: "item-1",
          submitting: false,
          submitted: false,
          error: null,
          selectedDecision: null,
          params: {
            threadId: "thread-1",
            turnId: "turn-1",
            itemId: "item-1",
            command: "git status",
            cwd: "D:/github/codex",
            reason: "need approval",
          },
        },
      ],
    });

    render(<TimelineView session={session} onSubmitApproval={onSubmitApproval} />);

    fireEvent.click(screen.getByRole("button", { name: "accept" }));
    expect(onSubmitApproval).toHaveBeenCalledWith("approval-1", "accept");
  });

  it("renders submitting approval state with disabled actions", () => {
    const session = createSession({
      approvals: [
        {
          id: "approval-1",
          kind: "command",
          createdAt: 300,
          requestId: "request-1",
          threadId: "thread-1",
          turnId: "turn-1",
          itemId: "item-1",
          submitting: true,
          submitted: false,
          error: null,
          selectedDecision: "accept",
          params: {
            threadId: "thread-1",
            turnId: "turn-1",
            itemId: "item-1",
            command: "git status",
            cwd: "D:/github/codex",
            reason: "need approval",
          },
        },
      ],
    });

    render(<TimelineView session={session} onSubmitApproval={() => {}} />);

    expect(screen.getByText("Command approval (submitting)")).toBeInTheDocument();
    expect(screen.getByText("Submitting decision...")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "accept" })).toBeDisabled();
  });

  it("renders failed approval state and allows retry", () => {
    const onSubmitApproval = vi.fn();
    const session = createSession({
      approvals: [
        {
          id: "approval-1",
          kind: "command",
          createdAt: 300,
          requestId: "request-1",
          threadId: "thread-1",
          turnId: "turn-1",
          itemId: "item-1",
          submitting: false,
          submitted: false,
          error: "network timeout",
          selectedDecision: "accept",
          params: {
            threadId: "thread-1",
            turnId: "turn-1",
            itemId: "item-1",
            command: "git status",
            cwd: "D:/github/codex",
            reason: "need approval",
          },
        },
      ],
    });

    render(<TimelineView session={session} onSubmitApproval={onSubmitApproval} />);

    expect(screen.getByText("Command approval (failed)")).toBeInTheDocument();
    expect(screen.getByText("Submit failed. Retry with another decision.")).toBeInTheDocument();
    expect(screen.getByText("network timeout")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "decline" }));
    expect(onSubmitApproval).toHaveBeenCalledWith("approval-1", "decline");
  });

  it("renders tool event incremental trace metadata", () => {
    const session = createSession({
      toolEvents: [
        {
          id: "tool-1",
          timestamp: 100,
          kind: "itemStarted",
          threadId: "thread-1",
          turnId: "turn-1",
          itemId: "item-1",
          title: "command: git status",
          detail: "starting",
          traceId: "thread-1:turn-1:item-1",
          tracePhase: "itemStarted",
          traceSequence: 1,
        },
        {
          id: "tool-2",
          timestamp: 200,
          kind: "commandOutput",
          threadId: "thread-1",
          turnId: "turn-1",
          itemId: "item-1",
          title: "command output",
          detail: "line 1",
          traceId: "thread-1:turn-1:item-1",
          tracePhase: "delta",
          traceSequence: 2,
          deltaSequence: 1,
        },
        {
          id: "tool-3",
          timestamp: 300,
          kind: "itemCompleted",
          threadId: "thread-1",
          turnId: "turn-1",
          itemId: "item-1",
          title: "command: git status",
          detail: "done",
          traceId: "thread-1:turn-1:item-1",
          tracePhase: "itemCompleted",
          traceSequence: 3,
        },
      ],
    });

    render(<TimelineView session={session} onSubmitApproval={() => {}} />);

    expect(screen.getByText("itemStarted: command: git status")).toBeInTheDocument();
    expect(screen.getByText("delta: command output")).toBeInTheDocument();
    expect(
      screen.getByText("trace: thread-1:turn-1:item-1 | seq: 2 | delta: 1"),
    ).toBeInTheDocument();
    expect(screen.getByText("itemCompleted: command: git status")).toBeInTheDocument();
  });

  it("submits tool-input approval answers inline from timeline", () => {
    const onSubmitApproval = vi.fn();
    const session = createSession({
      approvals: [
        {
          id: "approval-tool-input-1",
          kind: "toolInput",
          createdAt: 300,
          requestId: "request-tool-input-1",
          threadId: "thread-1",
          turnId: "turn-1",
          itemId: "item-1",
          submitting: false,
          submitted: false,
          error: null,
          selectedDecision: null,
          params: {
            threadId: "thread-1",
            turnId: "turn-1",
            itemId: "item-1",
            questions: [
              {
                id: "q_mode",
                header: "Mode",
                question: "Choose mode",
                isOther: false,
                isSecret: false,
                options: [
                  {
                    label: "safe",
                    description: "Safe mode",
                  },
                  {
                    label: "fast",
                    description: "Fast mode",
                  },
                ],
              },
              {
                id: "q_token",
                header: "Token",
                question: "Provide token",
                isOther: true,
                isSecret: true,
                options: null,
              },
            ],
          },
        },
      ],
    });

    render(<TimelineView session={session} onSubmitApproval={onSubmitApproval} />);

    fireEvent.click(screen.getByRole("button", { name: "safe" }));
    fireEvent.change(screen.getByPlaceholderText("Enter custom answer"), {
      target: { value: "secret-value" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Submit answers" }));

    expect(onSubmitApproval).toHaveBeenCalledWith(
      "approval-tool-input-1",
      'toolInput:{"q_mode":"safe","q_token":"secret-value"}',
    );
  });

  it("renders turn diff with virtualized diff view", () => {
    const session = createSession({
      turnDiff: [
        "diff --git a/src/example.ts b/src/example.ts",
        "--- a/src/example.ts",
        "+++ b/src/example.ts",
        "@@ -1 +1 @@",
        "-before-line",
        "+after-line",
      ].join("\n"),
    });

    const { container } = render(<TimelineView session={session} onSubmitApproval={() => {}} />);

    expect(screen.getAllByText("Turn diff").length).toBeGreaterThan(0);
    expect(container.querySelector(".diff-view-thread")).toBeInTheDocument();
    expect(screen.getByText("after-line")).toBeInTheDocument();
  });

  it("renders applyPatch update changes as review diff and add/delete as fallback text", () => {
    const session = createSession({
      approvals: [
        {
          id: "approval-apply-1",
          kind: "applyPatch",
          createdAt: 300,
          requestId: "request-apply-1",
          threadId: "thread-1",
          turnId: "turn-1",
          itemId: "item-1",
          submitting: false,
          submitted: false,
          error: null,
          selectedDecision: null,
          params: {
            conversationId: "thread-1",
            callId: "call-1",
            reason: null,
            grantRoot: null,
            fileChanges: {
              "src/example.ts": {
                type: "update",
                move_path: null,
                unified_diff: "@@ -1 +1 @@\n-before\n+after-from-review",
              },
              "src/new.txt": {
                type: "add",
                content: "added-fallback-content",
              },
            },
          },
        },
      ],
    });

    const { container } = render(<TimelineView session={session} onSubmitApproval={() => {}} />);

    expect(screen.getByText("Apply-patch approval (queued)")).toBeInTheDocument();
    expect(container.querySelectorAll(".diff-view-review")).toHaveLength(1);
    expect(screen.getByText("after-from-review")).toBeInTheDocument();
    expect(screen.getByText("added-fallback-content")).toBeInTheDocument();
  });

  it("emits timeline performance budget attributes", () => {
    const session = createSession({
      transcript: Array.from({ length: 52 }, (_, index) => ({
        id: `msg-${index}`,
        timestamp: 100 + index,
        role: "assistant",
        markdown: `line-${index}`,
      })),
    });

    const { container } = render(<TimelineView session={session} onSubmitApproval={() => {}} />);
    const card = container.querySelector(".timeline-card");
    expect(card).toHaveAttribute("data-perf-first-screen-budget", "48");
    expect(card).toHaveAttribute("data-perf-long-session-budget", "140");
    expect(card).toHaveAttribute("data-perf-first-screen-within-budget", "false");
    expect(card).toHaveAttribute("data-perf-long-session-within-budget", "true");
  });
});
