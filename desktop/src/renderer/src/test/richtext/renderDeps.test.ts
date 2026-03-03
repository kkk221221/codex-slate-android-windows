import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ensureKatex,
  ensureMermaid,
  resetRichTextRenderDepsForTest,
} from "../../ui/richtext/renderDeps";

const localMocks = vi.hoisted(() => ({
  state: {
    katexInvalidShapeReadsRemaining: 0,
    mermaidInvalidShapeReadsRemaining: 0,
  },
  katexRenderToString: vi.fn((expression: string) => `<span class="katex-local">${expression}</span>`),
  mermaidInitialize: vi.fn(),
  mermaidRender: vi.fn(async (_id: string, _definition: string) => ({ svg: "<svg></svg>" })),
}));

vi.mock("katex/dist/katex.min.css", () => ({}));
vi.mock("katex", () => ({
  default: {
    get renderToString() {
      if (localMocks.state.katexInvalidShapeReadsRemaining > 0) {
        localMocks.state.katexInvalidShapeReadsRemaining -= 1;
        return undefined;
      }
      return localMocks.katexRenderToString;
    },
  },
}));
vi.mock("mermaid", () => ({
  default: {
    get initialize() {
      if (localMocks.state.mermaidInvalidShapeReadsRemaining > 0) {
        localMocks.state.mermaidInvalidShapeReadsRemaining -= 1;
        return undefined;
      }
      return localMocks.mermaidInitialize;
    },
    render: localMocks.mermaidRender,
  },
}));

describe("renderDeps local package loaders", () => {
  beforeEach(() => {
    resetRichTextRenderDepsForTest();
    vi.clearAllMocks();
    localMocks.state.katexInvalidShapeReadsRemaining = 0;
    localMocks.state.mermaidInvalidShapeReadsRemaining = 0;
    document.head.innerHTML = "";
  });

  it("loads katex from local package without CDN link/script injection", async () => {
    const katex = await ensureKatex();

    expect(katex).not.toBeNull();
    expect(katex?.renderToString("x+y")).toContain("katex-local");
    expect(localMocks.katexRenderToString).toHaveBeenCalledWith("x+y");
    expect(document.head.querySelector('script[src*="cdn.jsdelivr.net/npm/katex"]')).toBeNull();
    expect(document.head.querySelector('link[href*="cdn.jsdelivr.net/npm/katex"]')).toBeNull();
  });

  it("retries katex load after transient invalid module shape", async () => {
    localMocks.state.katexInvalidShapeReadsRemaining = 1;

    const first = await ensureKatex();
    const second = await ensureKatex();

    expect(first).toBeNull();
    expect(second).not.toBeNull();
    expect(second?.renderToString("x+y")).toContain("katex-local");
    expect(localMocks.katexRenderToString).toHaveBeenCalledWith("x+y");
  });

  it("loads mermaid from local package and initializes once", async () => {
    const mermaidOnce = await ensureMermaid();
    const mermaidTwice = await ensureMermaid();

    expect(mermaidOnce).not.toBeNull();
    expect(mermaidOnce).toBe(mermaidTwice);
    expect(localMocks.mermaidInitialize).toHaveBeenCalledTimes(1);

    await mermaidOnce?.render("graph-id", "graph TD; A-->B;");
    expect(localMocks.mermaidRender).toHaveBeenCalledWith("graph-id", "graph TD; A-->B;");
    expect(document.head.querySelector('script[src*="cdn.jsdelivr.net/npm/mermaid"]')).toBeNull();
  });

  it("retries mermaid load after transient invalid module shape", async () => {
    localMocks.state.mermaidInvalidShapeReadsRemaining = 1;

    const first = await ensureMermaid();
    const second = await ensureMermaid();

    expect(first).toBeNull();
    expect(second).not.toBeNull();
    expect(localMocks.mermaidInitialize).toHaveBeenCalledTimes(1);
  });

  it("retries mermaid initialize after transient failure", async () => {
    localMocks.mermaidInitialize
      .mockImplementationOnce(() => {
        throw new Error("transient initialize failure");
      })
      .mockImplementation(() => {});

    const first = await ensureMermaid();
    const second = await ensureMermaid();

    expect(first).toBeNull();
    expect(second).not.toBeNull();
    expect(localMocks.mermaidInitialize).toHaveBeenCalledTimes(2);
  });
});

