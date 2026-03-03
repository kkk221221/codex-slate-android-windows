import { describe, expect, it } from "vitest";
import { runMarkdownPipeline } from "../../ui/richtext/markdownPipeline";

describe("markdownPipeline", () => {
  it("parses heading/list/quote/code blocks with semantic block kinds", () => {
    const markdown = [
      "# Title",
      "",
      "- item one",
      "- item two",
      "",
      "> quoted line",
      "",
      "```ts",
      "const answer = 42",
      "```",
    ].join("\n");

    const blocks = runMarkdownPipeline(markdown);
    expect(blocks[0]).toMatchObject({ type: "heading", level: 1, text: "Title" });
    expect(blocks[1]).toMatchObject({ type: "unorderedList", items: ["item one", "item two"] });
    expect(blocks[2]).toMatchObject({ type: "quote", text: "quoted line" });
    expect(blocks[3]).toMatchObject({ type: "code", language: "ts", code: "const answer = 42" });
  });

  it("normalizes paragraph whitespace via default pipeline plugin", () => {
    const blocks = runMarkdownPipeline("a   b\n c");
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({ type: "paragraph", text: "a b c" });
  });

  it("preserves GFM inline semantics in paragraph/list blocks", () => {
    const markdown = [
      "A [link](https://example.test), **bold**, *italic*, `code`, and ~~strike~~.",
      "",
      "- [ ] task one",
      "- [x] task two",
    ].join("\n");

    const blocks = runMarkdownPipeline(markdown);
    expect(blocks[0]).toMatchObject({
      type: "paragraph",
      text: "A [link](https://example.test), **bold**, *italic*, `code`, and ~~strike~~.",
    });
    expect(blocks[1]).toMatchObject({
      type: "unorderedList",
      items: ["[ ] task one", "[x] task two"],
    });
  });

  it("parses math blocks via remark-math", () => {
    const markdown = ["$$", "a^2+b^2=c^2", "$$"].join("\n");
    const blocks = runMarkdownPipeline(markdown);
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({ type: "math", expression: "a^2+b^2=c^2" });
  });

  it("keeps table as semantic table block instead of paragraph downgrade", () => {
    const markdown = [
      "| Name | Score |",
      "| --- | ---: |",
      "| alpha | 10 |",
      "| beta | 20 |",
    ].join("\n");

    const blocks = runMarkdownPipeline(markdown);
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({
      type: "table",
      header: ["Name", "Score"],
      rows: [
        ["alpha", "10"],
        ["beta", "20"],
      ],
    });
  });

  it("keeps html as safe html fallback block with escaped payload", () => {
    const markdown = [
      "<div class=\"danger\">",
      "  <script>alert('xss')</script>",
      "</div>",
    ].join("\n");

    const blocks = runMarkdownPipeline(markdown);
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({
      type: "html",
      raw: "<div class=\"danger\">\n  <script>alert('xss')</script>\n</div>",
      escaped:
        "&lt;div class=&quot;danger&quot;&gt;\n  &lt;script&gt;alert(&#39;xss&#39;)&lt;/script&gt;\n&lt;/div&gt;",
    });
  });

  it("promotes pdf markdown link and pdf-preview fenced block into semantic pdfPreview blocks", () => {
    const markdown = [
      "[Spec PDF](https://example.test/spec.pdf)",
      "",
      "```pdf-preview",
      "https://example.test/design.pdf",
      "title: Design Notes",
      "```",
    ].join("\n");

    const blocks = runMarkdownPipeline(markdown);
    expect(blocks[0]).toMatchObject({
      type: "pdfPreview",
      source: "https://example.test/spec.pdf",
      title: "Spec PDF",
    });
    expect(blocks[1]).toMatchObject({
      type: "pdfPreview",
      source: "https://example.test/design.pdf",
      title: "Design Notes",
    });
  });
});
