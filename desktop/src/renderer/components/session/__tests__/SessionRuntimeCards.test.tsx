import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { SessionActivityCard } from "../../../../logic";
import { SessionRuntimeCards } from "../SessionRuntimeCards";

function makeDynamicToolActivity(
  partial: Partial<Extract<SessionActivityCard, { kind: "dynamicTool" }>> = {},
): Extract<SessionActivityCard, { kind: "dynamicTool" }> {
  return {
    kind: "dynamicTool",
    id: partial.id ?? "activity-tool-1",
    requestId: partial.requestId ?? "req-tool-1",
    timestamp: partial.timestamp ?? 1,
    threadId: partial.threadId ?? "thread-1",
    turnId: partial.turnId ?? "turn-1",
    tool: partial.tool ?? "desktop.execCommand",
    action: partial.action ?? null,
    callId: partial.callId ?? "call-1",
    status: partial.status ?? "completed",
    argumentsText: partial.argumentsText ?? '{"command":"echo hi"}',
    outputText: partial.outputText ?? "exitCode: 0",
    outputImages: partial.outputImages ?? [],
    success: partial.success ?? true,
    url: partial.url ?? null,
  };
}

function makeChatGptActivity(
  partial: Partial<Extract<SessionActivityCard, { kind: "chatgptAuthRefresh" }>> = {},
): Extract<SessionActivityCard, { kind: "chatgptAuthRefresh" }> {
  return {
    kind: "chatgptAuthRefresh",
    id: partial.id ?? "activity-auth-1",
    requestId: partial.requestId ?? "req-auth-1",
    timestamp: partial.timestamp ?? 2,
    threadId: partial.threadId ?? null,
    turnId: partial.turnId ?? null,
    status: partial.status ?? "completed",
    chatgptAccountId: partial.chatgptAccountId ?? "workspace-1",
    planType: partial.planType ?? "plus",
    detail: partial.detail ?? null,
  };
}

describe("SessionRuntimeCards", () => {
  it("renders live model reroute controls for the active turn", async () => {
    const user = userEvent.setup();
    const onStopTurn = vi.fn();
    const onDismissModelReroute = vi.fn();

    render(
      <SessionRuntimeCards
        currentThreadId="thread-1"
        currentTurnId="turn-1"
        modelReroutes={[
          {
            threadId: "thread-1",
            turnId: "turn-1",
            fromModel: "openai:gpt-5-codex",
            toModel: "openai:gpt-4.1-mini",
            reason: "highRiskCyberActivity",
          },
        ]}
        activityCards={[]}
        onDismissActivity={vi.fn()}
        onDismissModelReroute={onDismissModelReroute}
        onStopTurn={onStopTurn}
      />,
    );

    expect(screen.getByText("Model rerouted")).toBeInTheDocument();
    expect(screen.getByText("fromModel: openai:gpt-5-codex")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Stop" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continue" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(onDismissModelReroute).toHaveBeenCalledWith("thread-1", "turn-1");

    await user.click(screen.getByRole("button", { name: "Stop" }));
    expect(onStopTurn).toHaveBeenCalledTimes(1);
  });

  it("renders runtime tool and auth cards in the real session surface", async () => {
    const user = userEvent.setup();
    const onDismissActivity = vi.fn();

    render(
      <SessionRuntimeCards
        currentThreadId="thread-1"
        currentTurnId="turn-1"
        modelReroutes={[]}
        activityCards={[
          makeDynamicToolActivity({
            id: "activity-open",
            tool: "desktop.openExternal",
            outputText: "Opened external URL: https://example.com",
            url: "https://example.com",
          }),
          makeDynamicToolActivity({
            id: "activity-exec",
            tool: "desktop.execCommand",
            outputText: "exitCode: 0\n\nstdout:\nok",
          }),
          makeChatGptActivity(),
          makeDynamicToolActivity({
            id: "activity-other-thread",
            threadId: "thread-2",
            tool: "desktop.echo",
            outputText: "hello from tool",
          }),
        ]}
        onDismissActivity={onDismissActivity}
        onDismissModelReroute={vi.fn()}
      />,
    );

    expect(screen.getByText("Open external link (auto)")).toBeInTheDocument();
    expect(screen.getByText("Refreshing ChatGPT auth tokens")).toBeInTheDocument();
    expect(screen.getByText("Dynamic tool: desktop.execCommand")).toBeInTheDocument();
    expect(screen.queryByText("hello from tool")).not.toBeInTheDocument();

    const doneButtons = screen.getAllByRole("button", { name: "Done" });
    await user.click(doneButtons[0]!);
    await user.click(doneButtons[1]!);
    await user.click(doneButtons[2]!);

    expect(onDismissActivity).toHaveBeenCalledTimes(3);
    expect(onDismissActivity).toHaveBeenNthCalledWith(1, "activity-auth-1");
    expect(onDismissActivity).toHaveBeenNthCalledWith(2, "activity-exec");
    expect(onDismissActivity).toHaveBeenNthCalledWith(3, "activity-open");
  });

  it("renders in-progress dynamic tool activity separately from completed output", () => {
    render(
      <SessionRuntimeCards
        currentThreadId="thread-1"
        currentTurnId="turn-1"
        modelReroutes={[]}
        activityCards={[
          makeDynamicToolActivity({
            id: "activity-in-progress",
            status: "inProgress",
            tool: "desktop.execCommand",
            outputText: null,
            success: null,
          }),
        ]}
        onDismissActivity={vi.fn()}
        onDismissModelReroute={vi.fn()}
      />,
    );

    expect(screen.getByText("Dynamic tool: desktop.execCommand")).toBeInTheDocument();
    expect(screen.getByText(/status: inProgress/)).toBeInTheDocument();
    expect(screen.getByText("Waiting for client response...")).toBeInTheDocument();
  });

  it("renders embedded_browser actions with specific labels and screenshots", () => {
    render(
      <SessionRuntimeCards
        currentThreadId="thread-1"
        currentTurnId="turn-1"
        modelReroutes={[]}
        activityCards={[
          makeDynamicToolActivity({
            id: "activity-browser-snapshot",
            tool: "embedded_browser",
            action: "snapshot",
            outputText: '{\n  "url": "https://example.com",\n  "title": "Example"\n}',
            outputImages: ["data:image/png;base64,ZmFrZQ=="],
          }),
          makeDynamicToolActivity({
            id: "activity-browser-progress",
            status: "inProgress",
            tool: "embedded_browser",
            action: "navigate",
            argumentsText: '{"action":"navigate","url":"https://example.com"}',
            outputText: null,
            outputImages: [],
            success: null,
          }),
        ]}
        onDismissActivity={vi.fn()}
        onDismissModelReroute={vi.fn()}
      />,
    );

    expect(screen.getByText("Embedded browser: Snapshot")).toBeInTheDocument();
    expect(screen.getByText("Embedded browser: Navigate")).toBeInTheDocument();
    expect(screen.getByText("action: navigate", { exact: false })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Tool output 1" })).toHaveAttribute(
      "src",
      "data:image/png;base64,ZmFrZQ==",
    );
  });

  it("renders embedded_browser open_external with the auto-open card", () => {
    render(
      <SessionRuntimeCards
        currentThreadId="thread-1"
        currentTurnId="turn-1"
        modelReroutes={[]}
        activityCards={[
          makeDynamicToolActivity({
            id: "activity-browser-open",
            tool: "embedded_browser",
            action: "open_external",
            outputText: "Opened external URL: https://example.com",
            url: "https://example.com",
          }),
        ]}
        onDismissActivity={vi.fn()}
        onDismissModelReroute={vi.fn()}
      />,
    );

    expect(screen.getByText("Open external link (auto)")).toBeInTheDocument();
    expect(screen.getByText(/embedded_browser\.open_external/)).toBeInTheDocument();
    expect(screen.getByText("url: https://example.com")).toBeInTheDocument();
  });
});
