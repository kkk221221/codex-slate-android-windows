// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { AppServerRequest } from "../../shared/appserver";
import {
  extractServerRequestThreadId,
  parseServerRequestResponseContext,
  PendingServerRequestRegistry,
} from "../serverRequestBinding";

describe("serverRequestBinding", () => {
  it("extracts thread bindings from all supported request shapes", () => {
    const toolInputRequest = {
      method: "item/tool/requestUserInput",
      id: "req-1",
      params: {
        threadId: "thread-1",
        turnId: "turn-1",
        itemId: "item-1",
        questions: [],
      },
    } as AppServerRequest;
    const applyPatchRequest = {
      method: "applyPatchApproval",
      id: "req-2",
      params: {
        conversationId: "thread-2",
        callId: "call-1",
        fileChanges: {},
        reason: null,
        grantRoot: null,
      },
    } as AppServerRequest;
    const refreshRequest = {
      method: "account/chatgptAuthTokens/refresh",
      id: "req-3",
      params: {
        reason: "unauthorized",
        previousAccountId: null,
      },
    } as AppServerRequest;

    expect(extractServerRequestThreadId(toolInputRequest)).toBe("thread-1");
    expect(extractServerRequestThreadId(applyPatchRequest)).toBe("thread-2");
    expect(extractServerRequestThreadId(refreshRequest)).toBeNull();
  });

  it("fails closed when a thread-scoped request lacks thread binding", () => {
    const registry = new PendingServerRequestRegistry();
    const invalidRequest = {
      method: "item/tool/call",
      id: "req-invalid",
      params: {
        threadId: "",
        turnId: "turn-1",
        callId: "call-1",
        tool: "desktop.echo",
        arguments: {},
      },
    } as AppServerRequest;

    expect(() => registry.register(invalidRequest)).toThrow(/Missing thread binding/);
  });

  it("validates method and thread context during consume", () => {
    const registry = new PendingServerRequestRegistry();
    const request = {
      method: "item/fileChange/requestApproval",
      id: "req-approve",
      params: {
        threadId: "thread-A",
        turnId: "turn-1",
        itemId: "item-1",
      },
    } as AppServerRequest;
    registry.register(request);

    expect(() =>
      registry.consume("req-approve", {
        method: "item/fileChange/requestApproval",
        threadId: "thread-B",
      }),
    ).toThrow(/thread mismatch/);

    registry.register(request);
    expect(() =>
      registry.consume("req-approve", {
        method: "item/tool/requestUserInput",
        threadId: "thread-A",
      }),
    ).toThrow(/method mismatch/);

    registry.register(request);
    const consumed = registry.consume("req-approve", {
      method: "item/fileChange/requestApproval",
      threadId: "thread-A",
    });
    expect(consumed.requestId).toBe("req-approve");
  });

  it("parses response context payloads safely", () => {
    expect(
      parseServerRequestResponseContext({
        method: "item/tool/requestUserInput",
        threadId: "thread-1",
      }),
    ).toEqual({
      method: "item/tool/requestUserInput",
      threadId: "thread-1",
    });
    expect(parseServerRequestResponseContext({ method: "item/tool/requestUserInput" })).toEqual({
      method: "item/tool/requestUserInput",
      threadId: null,
    });
    expect(parseServerRequestResponseContext({})).toBeNull();
    expect(parseServerRequestResponseContext(null)).toBeNull();
  });
});
