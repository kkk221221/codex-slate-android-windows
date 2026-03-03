import { describe, expect, it } from "vitest";
import {
  approvalPolicyFromInput,
  buildMcpEditorDraft,
  buildMcpValueFromEditor,
  buildProfileOptions,
  buildRateLimitsByLimitId,
  buildUsageAutoTopupValue,
  formatLayerOriginHint,
  normalizeWorktreeKeepCount,
  parseMcpServers,
  parseRemoteConnections,
  parseUsageAutoTopup,
  parseWorktreeListPorcelain,
  parseWorktreeKeepCountDraft,
  serializeRemoteConnections,
  validateRemoteConnections,
  validateUsageAutoTopup,
  validateWorktreeCreateDraft,
  validateWorktreeKeepCountDraft,
  validateWorktreeRemovePath,
} from "../ui/components/settings-console";
import type { McpServerConfigView } from "../ui/components/settings-console";

describe("settings-console logic", () => {
  it("parses and serializes remote connections", () => {
    const raw = `[[remote_connections]]
display_name = "prod"
ssh_host = "example.com"
ssh_port = 22
local_port = 20001
remote_port = 9234
host_id = "remote-ssh:prod"
identity = "~/.ssh/id_rsa"`;

    const parsed = parseRemoteConnections(raw);
    expect(parsed).toHaveLength(1);
    expect(parsed[0]?.displayName).toBe("prod");
    expect(parsed[0]?.sshHost).toBe("example.com");
    expect(parsed[0]?.localPort).toBe("20001");

    const serialized = serializeRemoteConnections(parsed);
    expect(serialized).toContain("[[remote_connections]]");
    expect(serialized).toContain('display_name = "prod"');
    expect(serialized).toContain('ssh_host = "example.com"');
  });

  it("validates remote connections duplicates and succeeds for valid rows", () => {
    const duplicateError = validateRemoteConnections([
      {
        hostId: "remote-ssh:a",
        displayName: "A",
        sshHost: "a.example.com",
        sshPort: "22",
        identity: "",
        localPort: "20001",
        remotePort: "9234",
      },
      {
        hostId: "remote-ssh:b",
        displayName: "B",
        sshHost: "b.example.com",
        sshPort: "22",
        identity: "",
        localPort: "20001",
        remotePort: "9234",
      },
    ]);
    expect(duplicateError).toContain("localPort 20001 duplicates");

    const valid = validateRemoteConnections([
      {
        hostId: "remote-ssh:a",
        displayName: "A",
        sshHost: "a.example.com",
        sshPort: "22",
        identity: "",
        localPort: "20001",
        remotePort: "9234",
      },
      {
        hostId: "remote-ssh:b",
        displayName: "B",
        sshHost: "b.example.com",
        sshPort: "2222",
        identity: "",
        localPort: "20002",
        remotePort: "9235",
      },
    ]);
    expect(valid).toBeNull();
  });

  it("parses usage config and validates/enforces auto-topup constraints", () => {
    const parsed = parseUsageAutoTopup({
      usage: {
        auto_topup: {
          mode: "enabled",
          threshold: 150,
          "target-threshold": 250,
        },
      },
    } as never);
    expect(parsed.mode).toBe("enabled");
    expect(parsed.threshold).toBe("150");
    expect(parsed.targetThreshold).toBe("250");

    expect(validateUsageAutoTopup({ mode: "enabled", threshold: "124", targetThreshold: "200" })).toBe(
      "Threshold must be at least 125.",
    );
    expect(
      validateUsageAutoTopup({ mode: "enabled", threshold: "200", targetThreshold: "199" }),
    ).toBe("Target threshold must be greater than or equal to threshold.");
    expect(validateUsageAutoTopup({ mode: "enabled", threshold: "200", targetThreshold: "300" })).toBeNull();

    expect(buildUsageAutoTopupValue({ mode: "inherit", threshold: "", targetThreshold: "" })).toBeNull();
    expect(buildUsageAutoTopupValue({ mode: "disabled", threshold: "", targetThreshold: "" })).toEqual({
      mode: "disabled",
    });
  });

  it("supports MCP parsing and payload generation for stdio/http", () => {
    const servers = parseMcpServers({
      mcp_servers: {
        local: {
          enabled: true,
          command: "node",
          args: ["server.js"],
        },
        remote: {
          enabled: false,
          url: "https://mcp.example.com",
          bearer_token_env_var: "MCP_TOKEN",
        },
      },
    } as never);

    expect(servers).toHaveLength(2);
    const local = servers.find((item) => item.name === "local");
    const remote = servers.find((item) => item.name === "remote");
    expect(local?.transport).toBe("stdio");
    expect(remote?.transport).toBe("streamable_http");

    const localDraft = buildMcpEditorDraft(local as McpServerConfigView);
    const localPayload = buildMcpValueFromEditor(localDraft);
    expect(localPayload).toMatchObject({ command: "node", enabled: true });

    const remoteDraft = buildMcpEditorDraft(remote as McpServerConfigView);
    const remotePayload = buildMcpValueFromEditor(remoteDraft);
    expect(remotePayload).toMatchObject({
      url: "https://mcp.example.com",
      enabled: false,
      bearer_token_env_var: "MCP_TOKEN",
    });
  });

  it("handles worktree validation and helper selectors", () => {
    expect(parseWorktreeKeepCountDraft("0")).toBeNull();
    expect(parseWorktreeKeepCountDraft("3")).toBe(3);
    expect(validateWorktreeKeepCountDraft("0")).toContain("greater than or equal to 1");
    expect(validateWorktreeKeepCountDraft("5")).toBeNull();
    expect(validateWorktreeCreateDraft("", "feature-x")).toBe("Worktree path is required.");
    expect(validateWorktreeCreateDraft("D:/wt/feature-x", "")).toBe("Branch is required.");
    expect(validateWorktreeCreateDraft("D:/wt/feature-x", "feature-x")).toBeNull();
    expect(validateWorktreeRemovePath("")).toBe("Worktree path is required.");
    expect(validateWorktreeRemovePath("D:/wt/feature-x")).toBeNull();
    expect(normalizeWorktreeKeepCount(null)).toBe("1");
    expect(normalizeWorktreeKeepCount(4)).toBe("4");

    expect(buildProfileOptions({ profiles: { dev: {}, prod: {} } } as never, "qa")).toEqual([
      "qa",
      "dev",
      "prod",
    ]);
    expect(buildRateLimitsByLimitId({ a: null, b: { used_percent: 12 } as never })).toEqual({
      b: { used_percent: 12 },
    });
  });

  it("parses git worktree porcelain output", () => {
    const output = `worktree D:/repo
HEAD abc123
branch refs/heads/main

worktree D:/repo-worktrees/feature-x
HEAD def456
branch refs/heads/feature/x
locked in use

worktree D:/repo-worktrees/detached
HEAD 123def
detached
prunable stale metadata`;

    const parsed = parseWorktreeListPorcelain(output);
    expect(parsed).toEqual([
      {
        path: "D:/repo",
        head: "abc123",
        branch: "main",
        detached: false,
        lockedReason: null,
        prunableReason: null,
      },
      {
        path: "D:/repo-worktrees/feature-x",
        head: "def456",
        branch: "feature/x",
        detached: false,
        lockedReason: "in use",
        prunableReason: null,
      },
      {
        path: "D:/repo-worktrees/detached",
        head: "123def",
        branch: null,
        detached: true,
        lockedReason: null,
        prunableReason: "stale metadata",
      },
    ]);
  });

  it("parses approval policy and origin hint formatting", () => {
    expect(approvalPolicyFromInput("auto")).toBe("auto");
    expect(approvalPolicyFromInput('{"mode":"manual"}')).toEqual({ mode: "manual" });
    expect(formatLayerOriginHint(null, null)).toBe("config origin unavailable");
    expect(formatLayerOriginHint("v1", "user")).toContain("origin: user");
  });
});
