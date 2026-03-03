import { describe, expect, it } from "vitest";
import {
  HIGHLIGHT_JS_PROVIDER,
  getTokenClassName,
  resolveCodeHighlightTheme,
  tokenizeCode,
} from "../../ui/richtext/codeHighlight";

describe("codeHighlight", () => {
  it("tokenizes code with keyword/number/string/comment kinds", () => {
    const tokens = tokenizeCode(
      "// comment\nconst value = 42\nconst text = 'ok'",
      "ts",
    );

    const kinds = tokens.map((token) => token.kind);
    expect(kinds).toContain("comment");
    expect(kinds).toContain("keyword");
    expect(kinds).toContain("number");
    expect(kinds).toContain("string");
    expect(tokens.some((token) => (token.className ?? "").includes("hljs-keyword"))).toBe(true);
    expect(tokens.some((token) => (token.className ?? "").includes("hljs-comment"))).toBe(true);
  });

  it("resolves unknown theme to default and returns token class", () => {
    expect(resolveCodeHighlightTheme("unknown-theme")).toBe("codex-dark");
    expect(getTokenClassName("keyword", "unknown-theme")).toBe("rt-token-keyword");
    expect(getTokenClassName("comment", "solarized")).toBe("rt-token-comment");
  });

  it("prefers highlight.js provider as default provider", () => {
    expect(HIGHLIGHT_JS_PROVIDER.id).toBe("highlight.js-provider");
    const tokens = tokenizeCode("const x = 1", "ts");
    expect(tokens.length).toBeGreaterThan(0);
  });
});
