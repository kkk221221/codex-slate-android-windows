// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Thread } from "../../protocol/v2/Thread";
import {
  forgetObservedThread,
  mergeObservedThreadsIntoList,
  rememberObservedThread,
} from "../threadListOverlay";

function makeThread(id: string, updatedAt: number, cwd = "D:/github/codex"): Thread {
  return {
    id,
    preview: `preview-${id}`,
    ephemeral: true,
    modelProvider: "openai",
    createdAt: updatedAt - 1,
    updatedAt,
    status: { type: "idle" },
    path: null,
    cwd,
    cliVersion: "0.1.0",
    source: "appServer",
    agentNickname: null,
    agentRole: null,
    gitInfo: null,
    name: null,
    turns: [],
  };
}

describe("threadListOverlay", () => {
  it("merges a freshly observed thread into a stale active thread list", () => {
    const observedThreads = rememberObservedThread({}, makeThread("thread-new", 200), false, 1_000);
    const merged = mergeObservedThreadsIntoList(
      observedThreads,
      {
        data: [makeThread("thread-old", 100)],
        nextCursor: null,
      },
      { archived: false, now: 2_000, ttlMs: 30_000 },
    );

    expect(merged.response.data.map((thread) => thread.id)).toEqual(["thread-new", "thread-old"]);
  });

  it("drops observed threads once the authoritative list catches up", () => {
    const observedThreads = rememberObservedThread({}, makeThread("thread-new", 200), false, 1_000);
    const merged = mergeObservedThreadsIntoList(
      observedThreads,
      {
        data: [makeThread("thread-new", 210)],
        nextCursor: null,
      },
      { archived: false, now: 2_000, ttlMs: 30_000 },
    );

    expect(merged.response.data.map((thread) => thread.id)).toEqual(["thread-new"]);
    expect(merged.observedThreadsById).toEqual({});
  });

  it("expires stale observed threads", () => {
    const observedThreads = rememberObservedThread({}, makeThread("thread-new", 200), false, 1_000);
    const merged = mergeObservedThreadsIntoList(
      observedThreads,
      {
        data: [],
        nextCursor: null,
      },
      { archived: false, now: 40_000, ttlMs: 30_000 },
    );

    expect(merged.response.data).toEqual([]);
    expect(merged.observedThreadsById).toEqual({});
  });

  it("does not leak active observed threads into archived lists", () => {
    const observedThreads = rememberObservedThread({}, makeThread("thread-new", 200), false, 1_000);
    const merged = mergeObservedThreadsIntoList(
      observedThreads,
      {
        data: [],
        nextCursor: null,
      },
      { archived: true, now: 2_000, ttlMs: 30_000 },
    );

    expect(merged.response.data).toEqual([]);
    expect(Object.keys(merged.observedThreadsById)).toEqual(["thread-new"]);
  });

  it("forgets explicitly removed observed threads", () => {
    const observedThreads = rememberObservedThread({}, makeThread("thread-new", 200), false, 1_000);

    expect(forgetObservedThread(observedThreads, "thread-new")).toEqual({});
  });
});
