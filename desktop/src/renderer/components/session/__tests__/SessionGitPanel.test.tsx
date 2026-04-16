import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { SessionGitPanel } from "../SessionGitPanel";

function buildChangesProps() {
  return {
    open: true as const,
    turnDiff: [
      "diff --git a/src/turn.ts b/src/turn.ts",
      "index 9999999..aaaaaaa 100644",
      "--- a/src/turn.ts",
      "+++ b/src/turn.ts",
      "@@ -1 +1,2 @@",
      " export const turn = true;",
      "+export const updatedByTurn = true;",
    ].join("\n"),
    changesPanel: {
      cwd: "D:/github/codex",
      repositoryInitialized: true,
      loading: false,
      error: null,
      actionBusy: false,
      actionError: null,
      stagedDiff: [
        "diff --git a/src/staged.ts b/src/staged.ts",
        "index 1111111..2222222 100644",
        "--- a/src/staged.ts",
        "+++ b/src/staged.ts",
        "@@ -1 +1,2 @@",
        " export const staged = true;",
        "+export const stagedOnly = true;",
      ].join("\n"),
      unstagedDiff: [
        "diff --git a/src/unstaged.ts b/src/unstaged.ts",
        "index 3333333..4444444 100644",
        "--- a/src/unstaged.ts",
        "+++ b/src/unstaged.ts",
        "@@ -1 +1 @@",
        "-export const value = 'before';",
        "+export const value = 'after';",
      ].join("\n"),
      untrackedDiff: [
        "diff --git a/src/new-file.ts b/src/new-file.ts",
        "new file mode 100644",
        "index 0000000..5555555",
        "--- /dev/null",
        "+++ b/src/new-file.ts",
        "@@ -0,0 +1 @@",
        "+export const untracked = true;",
      ].join("\n"),
      branchDiff: [
        "diff --git a/src/branch-file.ts b/src/branch-file.ts",
        "index 6666666..7777777 100644",
        "--- a/src/branch-file.ts",
        "+++ b/src/branch-file.ts",
        "@@ -1 +1,2 @@",
        " export const branch = true;",
        "+export const branchOnly = true;",
      ].join("\n"),
      branchBaseLabel: "origin/main",
      branchHeadLabel: "feature/changes",
    },
    onRefreshChanges: vi.fn(),
    onStageChanges: vi.fn(),
    onUnstageChanges: vi.fn(),
    onRestoreChanges: vi.fn(),
  };
}

describe("SessionGitPanel", () => {
  it("prefers unstaged changes when they are available and switches between change sources", async () => {
    const user = userEvent.setup();
    const props = buildChangesProps();

    render(<SessionGitPanel {...props} />);

    expect(screen.getByRole("button", { name: /select changes source/i })).toHaveTextContent("Unstaged");
    expect(screen.getByText("2 files changed · 2 additions · 1 deletion")).toBeInTheDocument();
    expect(screen.queryByText("+2")).not.toBeInTheDocument();
    expect(screen.getByText("src/unstaged.ts")).toBeInTheDocument();
    expect(screen.getByText("src/new-file.ts")).toBeInTheDocument();
    expect(screen.queryByText("src/staged.ts")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /select changes source/i }));
    await user.click(screen.getByRole("button", { name: /^staged 1$/i }));
    expect(screen.getByText("src/staged.ts")).toBeInTheDocument();
    expect(screen.queryByText("src/unstaged.ts")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /select changes source/i }));
    await user.click(screen.getByRole("button", { name: /^all branch changes 1$/i }));
    expect(screen.getByRole("button", { name: /select changes source/i })).toHaveTextContent("All branch changes");
    expect(screen.getByText("src/branch-file.ts")).toBeInTheDocument();
    expect(screen.queryByText("Changes")).not.toBeInTheDocument();
    expect(screen.queryByText(/review working tree changes before staging them/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /select changes source/i }));
    await user.click(screen.getByRole("button", { name: /^last turn changes 1$/i }));
    expect(screen.getByText("src/turn.ts")).toBeInTheDocument();
  });

  it("falls back to staged changes when unstaged changes are empty", () => {
    const props = buildChangesProps();

    render(
      <SessionGitPanel
        {...props}
        changesPanel={{
          ...props.changesPanel,
          unstagedDiff: "",
          untrackedDiff: "",
        }}
      />,
    );

    expect(screen.getByRole("button", { name: /select changes source/i })).toHaveTextContent("Staged");
    expect(screen.getByText("src/staged.ts")).toBeInTheDocument();
    expect(screen.queryByText("src/unstaged.ts")).not.toBeInTheDocument();
  });

  it("shows a loading state before the first diff payload arrives and then auto-selects the first populated source", () => {
    const props = buildChangesProps();
    const loadingProps = {
      ...props,
      changesPanel: {
        ...props.changesPanel,
        loading: true,
        stagedDiff: "",
        unstagedDiff: "",
        untrackedDiff: "",
        branchDiff: "",
      },
    };

    const { rerender } = render(<SessionGitPanel {...loadingProps} />);

    expect(screen.getByText(/loading local changes/i)).toBeInTheDocument();
    expect(screen.queryByText(/no unstaged or untracked changes/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /select changes source/i })).not.toBeInTheDocument();

    rerender(
      <SessionGitPanel
        {...props}
        changesPanel={{
          ...props.changesPanel,
          loading: false,
          unstagedDiff: "",
          untrackedDiff: "",
        }}
      />,
    );

    expect(screen.getByRole("button", { name: /select changes source/i })).toHaveTextContent("Staged");
    expect(screen.getByText("src/staged.ts")).toBeInTheDocument();
  });

  it("supports file tree navigation and split diff mode", async () => {
    const user = userEvent.setup();
    const props = buildChangesProps();

    render(<SessionGitPanel {...props} />);

    await user.click(screen.getByRole("button", { name: /open changes view options/i }));
    await user.click(screen.getByRole("button", { name: /show file tree/i }));

    expect(screen.getByText("Files")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /new-file\.ts/i }));
    expect(screen.getByText("src/new-file.ts")).toBeInTheDocument();
    expect(screen.queryByText("src/unstaged.ts")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /open changes view options/i }));
    await user.click(screen.getByRole("button", { name: /switch to split diff view/i }));
    expect(screen.getByText(/use unified diff view/i)).toBeInTheDocument();
  });

  it("runs bulk change actions for unstaged and staged modes", async () => {
    const user = userEvent.setup();
    const props = buildChangesProps();

    render(<SessionGitPanel {...props} />);

    await user.click(screen.getByRole("button", { name: /stage all/i }));
    expect(props.onStageChanges).toHaveBeenCalledWith(["src/unstaged.ts", "src/new-file.ts"]);

    await user.click(screen.getByRole("button", { name: /restore all/i }));
    expect(props.onRestoreChanges).toHaveBeenCalledWith(["src/unstaged.ts", "src/new-file.ts"]);

    await user.click(screen.getByRole("button", { name: /select changes source/i }));
    await user.click(screen.getByRole("button", { name: /^staged 1$/i }));
    await user.click(screen.getByRole("button", { name: /unstage all/i }));
    expect(props.onUnstageChanges).toHaveBeenCalledWith(["src/staged.ts"]);
  });

  it("shows the init repo guidance for non-git directories", async () => {
    const user = userEvent.setup();
    const onRefreshChanges = vi.fn();

    render(
      <SessionGitPanel
        open
        turnDiff=""
        changesPanel={{
          cwd: "D:/workspace/plain-folder",
          repositoryInitialized: false,
          loading: false,
          error: null,
          actionBusy: false,
          actionError: null,
          stagedDiff: "",
          unstagedDiff: "",
          untrackedDiff: "",
          branchDiff: "",
          branchBaseLabel: null,
          branchHeadLabel: null,
        }}
        onRefreshChanges={onRefreshChanges}
        onStageChanges={vi.fn()}
        onUnstageChanges={vi.fn()}
        onRestoreChanges={vi.fn()}
      />,
    );

    expect(screen.getByText(/initialize a git repository from the toolbar/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /refresh/i })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: /refresh/i }));
    expect(onRefreshChanges).not.toHaveBeenCalled();
  });
});
