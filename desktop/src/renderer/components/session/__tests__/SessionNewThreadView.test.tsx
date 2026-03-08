import type { WorkspaceProject } from "../../../../shared/appserver";
import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { SessionNewThreadView } from "../SessionNewThreadView";

const PROJECTS: WorkspaceProject[] = [
  {
    id: "project-1",
    name: "codex",
    roots: ["D:/github/codex"],
    primaryRoot: "D:/github/codex",
    createdAt: 1,
    updatedAt: 1,
  },
  {
    id: "project-2",
    name: "Win-Codex",
    roots: ["D:/github/codex/Win-Codex"],
    primaryRoot: "D:/github/codex/Win-Codex",
    createdAt: 2,
    updatedAt: 2,
  },
];

describe("SessionNewThreadView", () => {
  it("shows the currently selected project and lets the user switch projects", async () => {
    const user = userEvent.setup();
    const onSelectProject = vi.fn();

    render(
      <SessionNewThreadView
        projects={[...PROJECTS]}
        selectedProjectId="project-1"
        onSelectProject={onSelectProject}
        onAddProject={vi.fn()}
      />,
    );

    expect(screen.getByText("Let's build")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /codex/i })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /codex/i }));
    await user.click(screen.getByRole("option", { name: /Win-Codex/i }));
    expect(onSelectProject).toHaveBeenCalledWith("project-2");
  });

  it("adds a new project from the project menu", async () => {
    const user = userEvent.setup();
    const onAddProject = vi.fn();

    render(
      <SessionNewThreadView
        projects={[...PROJECTS]}
        selectedProjectId="project-1"
        onSelectProject={vi.fn()}
        onAddProject={onAddProject}
      />,
    );

    await user.click(screen.getByRole("button", { name: /codex/i }));
    await user.click(screen.getByRole("button", { name: /add new project/i }));
    expect(onAddProject).toHaveBeenCalledTimes(1);
  });
});
