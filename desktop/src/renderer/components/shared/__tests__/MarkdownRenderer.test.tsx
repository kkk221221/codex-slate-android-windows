import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MarkdownRenderer } from "../MarkdownRenderer";

describe("MarkdownRenderer local links", () => {
  const openPath = vi.fn();

  beforeEach(() => {
    openPath.mockReset().mockResolvedValue(undefined);
    Object.defineProperty(window, "codex", {
      configurable: true,
      value: {
        openPath,
      },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders relative local file links as plain text instead of clickable links", () => {
    render(
      <MarkdownRenderer
        markdown="Open [.codex/config.toml](.codex/config.toml)"
        linkBasePath="D:\\github\\codex\\codex-full"
      />,
    );

    expect(screen.queryByRole("link", { name: ".codex/config.toml" })).not.toBeInTheDocument();
    expect(screen.getByText((content) => content.includes("Open .codex/config.toml"))).toBeInTheDocument();
    expect(screen.queryByText("D:\\github\\codex\\codex-full\\.codex\\config.toml")).not.toBeInTheDocument();
    expect(openPath).not.toHaveBeenCalled();
  });

  it("leaves external links as normal browser links", () => {
    render(<MarkdownRenderer markdown="[docs](https://example.com/docs)" />);

    const link = screen.getByRole("link", { name: "docs" });
    expect(link).toHaveAttribute("href", "https://example.com/docs");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).not.toHaveAttribute("title");
  });

  it("renders slash-prefixed Windows absolute file links as plain text labels", () => {
    render(
      <MarkdownRenderer
        markdown="[config.toml](/C:/Users/kkk/Desktop/11/.codex/config.toml)"
        linkBasePath="D:\\github\\codex\\codex-full"
      />,
    );

    expect(screen.queryByRole("link", { name: "config.toml" })).not.toBeInTheDocument();
    expect(screen.getByText("config.toml")).toBeInTheDocument();
    expect(screen.queryByText("C:\\Users\\kkk\\Desktop\\11\\.codex\\config.toml")).not.toBeInTheDocument();
    expect(openPath).not.toHaveBeenCalled();
  });
});
