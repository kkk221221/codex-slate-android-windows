import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { SessionToolbar } from "../SessionToolbar";

describe("SessionToolbar", () => {
  it("renders the commit action for initialized repositories", async () => {
    const user = userEvent.setup();
    const onGitPrimaryAction = vi.fn();

    render(
      <SessionToolbar
        title="Example thread"
        gitBusy={false}
        gitPrimaryActionBusy={false}
        gitPrimaryActionLabel="Commit"
        gitPrimaryActionIcon="git-commit"
        diffAdded={4}
        diffRemoved={2}
        showWorktree
        onOpenWorkspace={vi.fn()}
        onGitPrimaryAction={onGitPrimaryAction}
        onOpenChangesPanel={vi.fn()}
        onCreateWorktree={vi.fn()}
        onOpenToolPanel={vi.fn()}
        onToggleRightPanel={vi.fn()}
      />,
    );

    const button = screen.getByRole("button", { name: /commit/i });
    expect(button).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /toggle right panel/i })).toBeInTheDocument();

    await user.click(button);
    expect(onGitPrimaryAction).toHaveBeenCalledTimes(1);
  });

  it("renders init repo for directories that are not git repositories", async () => {
    const user = userEvent.setup();
    const onGitPrimaryAction = vi.fn();

    render(
      <SessionToolbar
        title="Example thread"
        gitBusy={false}
        gitPrimaryActionBusy={false}
        gitPrimaryActionLabel="Init repo"
        gitPrimaryActionIcon="git-branch-plus"
        diffAdded={0}
        diffRemoved={0}
        showWorktree={false}
        onOpenWorkspace={vi.fn()}
        onGitPrimaryAction={onGitPrimaryAction}
        onOpenChangesPanel={vi.fn()}
        onCreateWorktree={vi.fn()}
        onOpenToolPanel={vi.fn()}
        onToggleRightPanel={vi.fn()}
      />,
    );

    const button = screen.getByRole("button", { name: /init repo/i });
    expect(button).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /worktree/i })).not.toBeInTheDocument();

    await user.click(button);
    expect(onGitPrimaryAction).toHaveBeenCalledTimes(1);
  });

  it("keeps the primary git action clickable while git status is refreshing", () => {
    render(
      <SessionToolbar
        title="Example thread"
        gitBusy={true}
        gitPrimaryActionBusy={false}
        gitPrimaryActionLabel="Init repo"
        gitPrimaryActionIcon="git-branch-plus"
        diffAdded={0}
        diffRemoved={0}
        showWorktree={false}
        onOpenWorkspace={vi.fn()}
        onGitPrimaryAction={vi.fn()}
        onOpenChangesPanel={vi.fn()}
        onCreateWorktree={vi.fn()}
        onOpenToolPanel={vi.fn()}
        onToggleRightPanel={vi.fn()}
      />,
    );

    expect(screen.getByRole("button", { name: /init repo/i })).toBeEnabled();
    expect(screen.getByRole("button", { name: /open activity panel/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /open activity panel/i })).toHaveTextContent("");
  });

  it("toggles the changes panel from the diff stats", async () => {
    const user = userEvent.setup();
    const onOpenChangesPanel = vi.fn();

    render(
      <SessionToolbar
        title="Example thread"
        gitBusy={false}
        gitPrimaryActionBusy={false}
        gitPrimaryActionLabel="Commit"
        gitPrimaryActionIcon="git-commit"
        diffAdded={7}
        diffRemoved={3}
        showWorktree={false}
        onOpenWorkspace={vi.fn()}
        onGitPrimaryAction={vi.fn()}
        onOpenChangesPanel={onOpenChangesPanel}
        onCreateWorktree={vi.fn()}
        onOpenToolPanel={vi.fn()}
        onToggleRightPanel={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: /toggle changes panel/i }));
    expect(onOpenChangesPanel).toHaveBeenCalledTimes(1);
  });

  it("keeps a panel icon button without the visible label", async () => {
    const user = userEvent.setup();
    const onToggleRightPanel = vi.fn();

    render(
      <SessionToolbar
        title="Example thread"
        gitBusy={false}
        gitPrimaryActionBusy={false}
        gitPrimaryActionLabel="Commit"
        gitPrimaryActionIcon="git-commit"
        diffAdded={1}
        diffRemoved={0}
        showWorktree={false}
        onOpenWorkspace={vi.fn()}
        onGitPrimaryAction={vi.fn()}
        onOpenChangesPanel={vi.fn()}
        onCreateWorktree={vi.fn()}
        onOpenToolPanel={vi.fn()}
        onToggleRightPanel={onToggleRightPanel}
      />,
    );

    const panelButton = screen.getByRole("button", { name: /toggle right panel/i });
    expect(panelButton).toHaveTextContent("");

    await user.click(panelButton);
    expect(onToggleRightPanel).toHaveBeenCalledTimes(1);
  });

  it("renders the activity control as an icon-only button", () => {
    render(
      <SessionToolbar
        title="Example thread"
        gitBusy={false}
        gitPrimaryActionBusy={false}
        gitPrimaryActionLabel="Commit"
        gitPrimaryActionIcon="git-commit"
        diffAdded={1}
        diffRemoved={0}
        showWorktree={false}
        onOpenWorkspace={vi.fn()}
        onGitPrimaryAction={vi.fn()}
        onOpenChangesPanel={vi.fn()}
        onCreateWorktree={vi.fn()}
        onOpenToolPanel={vi.fn()}
        onToggleRightPanel={vi.fn()}
      />,
    );

    expect(screen.getByRole("button", { name: /open activity panel/i })).toHaveTextContent("");
  });
});
