import { describe, expect, it } from "vitest";
import { normalizeProtocolTimestamp, toThreadListEntryFromProtocol } from "../threadTime";

describe("threadTime", () => {
  it("converts protocol unix-second timestamps to milliseconds", () => {
    expect(normalizeProtocolTimestamp(1_772_935_409)).toBe(1_772_935_409_000);
  });

  it("leaves millisecond timestamps unchanged", () => {
    expect(normalizeProtocolTimestamp(1_772_935_409_123)).toBe(1_772_935_409_123);
  });

  it("normalizes thread timestamps when building desktop thread entries", () => {
    const entry = toThreadListEntryFromProtocol(
      {
        id: "thread-1",
        preview: "hello",
        ephemeral: false,
        modelProvider: "openai",
        createdAt: 1_772_935_400,
        updatedAt: 1_772_935_409,
        status: { type: "idle" },
        path: null,
        cwd: "D:/github/codex",
        cliVersion: "0.1.0",
        source: "appServer",
        agentNickname: null,
        agentRole: null,
        gitInfo: null,
        name: "Thread One",
        turns: [],
      },
      false,
    );

    expect(entry.createdAt).toBe(1_772_935_400_000);
    expect(entry.updatedAt).toBe(1_772_935_409_000);
  });
});
