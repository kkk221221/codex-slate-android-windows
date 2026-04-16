// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import {
  browserSessionCommandFromToolInvocation,
  getBrowserSessionDynamicToolSpecs,
  invokeBrowserSessionTool,
} from "../../shared/browserSessionTools";

describe("browserSessionTools", () => {
  it("exposes dynamic tool specs for browser automation", () => {
    const specs = getBrowserSessionDynamicToolSpecs();

    expect(specs.map((spec) => spec.name)).toContain("browser_snapshot");
    expect(specs.map((spec) => spec.name)).toContain("browser_click");
    expect(specs.length).toBeGreaterThanOrEqual(10);
  });

  it("maps tool invocations to browser session commands", () => {
    expect(
      browserSessionCommandFromToolInvocation({
        tool: "browser_navigate",
        arguments: { url: "https://openai.com" },
      }),
    ).toEqual({
      type: "navigate",
      url: "https://openai.com",
    });

    expect(
      browserSessionCommandFromToolInvocation({
        tool: "browser_type",
        arguments: {
          selector: "input[name=q]",
          text: "codex",
          clear: false,
          submit: true,
        },
      }),
    ).toEqual({
      type: "type",
      selector: "input[name=q]",
      text: "codex",
      clear: false,
      submit: true,
    });
  });

  it("invokes the mapped command and returns tool-shaped output", async () => {
    const runCommand = vi.fn(async () => ({
      ok: true,
      url: "https://example.com/",
      title: "Example",
    }));

    const result = await invokeBrowserSessionTool(
      {
        tool: "browser_click",
        arguments: {
          selector: "#submit",
        },
      },
      runCommand,
    );

    expect(runCommand).toHaveBeenCalledWith({
      type: "click",
      selector: "#submit",
    });
    expect(result.structuredContent).toEqual({
      ok: true,
      url: "https://example.com/",
      title: "Example",
    });
    expect(result.content).toEqual([
      {
        type: "input_text",
        text: JSON.stringify(
          {
            ok: true,
            url: "https://example.com/",
            title: "Example",
          },
          null,
          2,
        ),
      },
    ]);
  });
});
