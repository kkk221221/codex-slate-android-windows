import { describe, expect, it } from "vitest";
import type { Turn } from "../../../protocol/v2/Turn";
import { hydrateFromTurns } from "../session/sessionModel";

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

  it("hydrates collabAgentToolCall items into tool events", () => {
    const turns: Turn[] = [
      {
        id: "turn-1",
        status: "completed",
        items: [
          {
            type: "collabAgentToolCall",
            id: "item-collab-1",
            tool: "spawnAgent",
            status: "completed",
            senderThreadId: "thread-1",
            receiverThreadIds: ["thread-2"],
            prompt: "investigate flaky tests",
            agentsStates: {
              "thread-2": {
                status: "running",
                message: null,
              },
            },
          },
        ] as Turn["items"],
        error: null,
      },
    ] as Turn[];

    const hydrated = hydrateFromTurns("thread-1", turns);

    expect(hydrated.toolEvents).toHaveLength(1);
    expect(hydrated.toolEvents[0]?.kind).toBe("itemCompleted");
    expect(hydrated.toolEvents[0]?.title).toBe("collab: spawnAgent");
    expect(hydrated.toolEvents[0]?.detail).toContain("receivers=thread-2");
    expect(hydrated.toolEvents[0]?.detail).toContain("agents=running=1");
    expect(hydrated.toolEvents[0]?.collab).toMatchObject({
      senderThreadId: "thread-1",
      receiverThreadIds: ["thread-2"],
      tool: "spawnAgent",
      status: "completed",
    });
  });

  it("preserves failed command status when hydrating tool events", () => {
    const turns: Turn[] = [
      {
        id: "turn-1",
        status: "failed",
        items: [
          {
            type: "commandExecution",
            id: "item-cmd-1",
            command: "pnpm test",
            cwd: "D:/github/codex",
            processId: null,
            status: "failed",
            commandActions: [],
            aggregatedOutput: "Tests failed",
            exitCode: 1,
            durationMs: 42,
          },
        ] as Turn["items"],
        error: null,
      },
    ] as Turn[];

    const hydrated = hydrateFromTurns("thread-1", turns);

    expect(hydrated.toolEvents).toHaveLength(1);
    expect(hydrated.toolEvents[0]?.kind).toBe("itemCompleted");
    expect(hydrated.toolEvents[0]?.itemStatus).toBe("failed");
    expect(hydrated.toolEvents[0]?.detail).toBe("Tests failed");
  });
});

