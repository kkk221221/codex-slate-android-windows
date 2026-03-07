import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { SessionComposer, type ComposerVariant } from "../SessionComposer";

interface RenderComposerOptions {
  promptDraft?: string;
  modelDraft?: string | null;
  variant?: ComposerVariant;
  permissionMode?: "default" | "full";
  pendingContent?: ReactNode;
}

function renderComposer({
  promptDraft = "",
  modelDraft = "openai:gpt-5-codex",
  variant = "default",
  permissionMode = "default",
  pendingContent,
}: RenderComposerOptions = {}) {
  const callbacks = {
    onPromptChange: vi.fn(),
    onPromptKeyDown: vi.fn(),
    onInsertPromptToken: vi.fn(),
    onSend: vi.fn(),
    onStop: vi.fn(),
    onSelectMode: vi.fn(),
    onModelInput: vi.fn(),
    onSelectEffort: vi.fn(),
    onPermissionChange: vi.fn(),
    onOpenVoiceInputHelp: vi.fn(),
  };

  const renderResult = render(
    <SessionComposer
      ready
      running={variant === "running"}
      variant={variant}
      promptDraft={promptDraft}
      modelDraft={modelDraft}
      modelOptions={[
        { model: "openai:gpt-5-codex", displayName: "GPT-5 Codex" },
        { model: "openai:gpt-4.1-mini", displayName: "GPT-4.1 mini" },
      ]}
      effortValue="medium"
      effortLabel="Medium"
      modeLabel="Code"
      cwdLabel="D:/github/codex"
      permissionMode={permissionMode}
      pendingContent={pendingContent}
      {...callbacks}
    />,
  );

  return { ...renderResult, ...callbacks };
}

describe("SessionComposer", () => {
  it("renders the real default composer flow and enables send only with prompt text", async () => {
    const user = userEvent.setup();
    const rendered = renderComposer();

    expect(screen.getByPlaceholderText("Ask Codex anything, @ to add files, / for commands")).toBeInTheDocument();
    const sendButton = rendered.container.querySelector(".send-btn");
    expect(sendButton).not.toBeNull();
    expect(sendButton).toBeDisabled();

    rendered.rerender(
      <SessionComposer
        ready
        running={false}
        variant="default"
        promptDraft="Ship the patch"
        modelDraft="openai:gpt-5-codex"
        modelOptions={[
          { model: "openai:gpt-5-codex", displayName: "GPT-5 Codex" },
          { model: "openai:gpt-4.1-mini", displayName: "GPT-4.1 mini" },
        ]}
        effortValue="medium"
        effortLabel="Medium"
        modeLabel="Code"
        cwdLabel="D:/github/codex"
        permissionMode="default"
        onPromptChange={rendered.onPromptChange}
        onPromptKeyDown={rendered.onPromptKeyDown}
        onInsertPromptToken={rendered.onInsertPromptToken}
        onSend={rendered.onSend}
        onStop={rendered.onStop}
        onSelectMode={rendered.onSelectMode}
        onModelInput={rendered.onModelInput}
        onSelectEffort={rendered.onSelectEffort}
        onPermissionChange={rendered.onPermissionChange}
        onOpenVoiceInputHelp={rendered.onOpenVoiceInputHelp}
      />,
    );

    expect(rendered.container.querySelector(".send-btn")).toBeEnabled();

    await user.click(screen.getByLabelText("Insert file reference token"));
    await user.click(screen.getByLabelText("Voice input status"));
    await user.click(rendered.container.querySelector(".send-btn") as HTMLButtonElement);

    expect(rendered.onInsertPromptToken).toHaveBeenCalledWith("@");
    expect(rendered.onOpenVoiceInputHelp).toHaveBeenCalledTimes(1);
    expect(rendered.onSend).toHaveBeenCalledTimes(1);
  });

  it("does not render the inline lock button and keeps permissions in the footer control", () => {
    renderComposer();

    expect(screen.queryByRole("button", { name: /lock/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Default permissions" })).toBeInTheDocument();
    expect(screen.getByLabelText("Voice input status")).toBeInTheDocument();
    expect(screen.getByLabelText("Send")).toBeInTheDocument();
  });

  it("routes mode, model, effort, and permission controls through the real callbacks", async () => {
    const user = userEvent.setup();
    const rendered = renderComposer();

    await user.click(screen.getByRole("button", { name: "Code" }));
    await user.click(screen.getByRole("button", { name: /Plan/ }));
    expect(rendered.onSelectMode).toHaveBeenCalledWith("plan");

    await user.click(screen.getByRole("button", { name: "GPT-5 Codex" }));
    await user.click(screen.getByRole("button", { name: /GPT-4.1 mini/ }));
    expect(rendered.onModelInput).toHaveBeenCalledWith("openai:gpt-4.1-mini");

    await user.click(screen.getByRole("button", { name: "Medium" }));
    await user.click(screen.getByRole("button", { name: /High/ }));
    expect(rendered.onSelectEffort).toHaveBeenCalledWith("high");

    await user.click(screen.getByRole("button", { name: "Default permissions" }));
    await user.click(screen.getByRole("button", { name: "Full access" }));
    expect(rendered.onPermissionChange).toHaveBeenCalledWith("full");
  });

  it("switches to running controls for an active turn", async () => {
    const user = userEvent.setup();
    const rendered = renderComposer({
      promptDraft: "Tighten the reducer",
      variant: "running",
    });

    expect(screen.getByPlaceholderText("Type to steer the AI...")).toBeInTheDocument();
    expect(rendered.container.querySelector(".send-btn")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Stop" }));
    expect(rendered.onStop).toHaveBeenCalledTimes(1);
  });

  it("keeps the composer shell visible but blocked while pending tool input is active", () => {
    const rendered = renderComposer({
      variant: "pending",
      pendingContent: <div>Awaiting tool input</div>,
    });

    expect(screen.getByText("Awaiting tool input")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Respond above to continue this turn")).toBeDisabled();
    expect(screen.getByRole("button", { name: "GPT-5 Codex" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Insert file reference token" })).toBeDisabled();
    expect(rendered.container.querySelector(".send-btn")).toBeDisabled();
  });
});
