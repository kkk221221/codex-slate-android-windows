import { describe, expect, it } from "vitest";
import type { Turn } from "../../../../protocol/v2/Turn";
import { hydrateFromTurns } from "../../ui/session/sessionModel";

describe("sessionModel hydrateFromTurns", () => {
  it("hydrates webSearch items into tool events", () => {
    const turns: Turn[] = [
      {
        id: "turn-1",
        status: "completed",
        items: [
          {
            type: "webSearch",
            id: "item-web-1",
            query: "codex ipc security",
            action: {
              type: "search",
              query: "codex ipc security",
              queries: ["codex ipc security"],
            },
          },
        ] as Turn["items"],
        error: null,
      },
    ] as Turn[];

    const hydrated = hydrateFromTurns("thread-1", turns);

    expect(hydrated.toolEvents).toHaveLength(1);
    expect(hydrated.toolEvents[0]?.title).toContain("web search");
    expect(hydrated.toolEvents[0]?.detail).toContain("codex ipc security");
  });
});
