import { useEffect, useMemo, useState } from "react";
import type { AppState, ModelByokProviderContractState, SettingsControllerApi } from "../../../logic";
import { parseErrorMessage } from "../../../logic";
import type { Account } from "../../../protocol/v2/Account";
import type { McpAuthStatus } from "../../../protocol/v2/McpAuthStatus";
import type { RateLimitSnapshot } from "../../../protocol/v2/RateLimitSnapshot";
import type { RateLimitWindow } from "../../../protocol/v2/RateLimitWindow";
import {
  EMBEDDED_BROWSER_DISPLAY_NAME,
  EMBEDDED_BROWSER_DYNAMIC_TOOL_SPEC,
  EMBEDDED_BROWSER_TOOL_NAME,
  isEmbeddedBrowserToolEnabled,
} from "../../../shared/embeddedBrowserTool";
import { SessionIcon } from "../session/SessionIcon";
import { ModalDialog } from "../shared/ModalDialog";
import { AppearanceSettings } from "./AppearanceSettings";
import {
  ConfigWarningCard,
  DeprecationNoticeCard,
  McpOauthCompletedCard,
  McpOauthInProgressCard,
} from "../session/SystemCards";

import claudeLogoUrl from "../../../../design/images/claude-color.svg?url";
import deepseekLogoUrl from "../../../../design/images/deepseek-color.svg?url";
import geminiLogoUrl from "../../../../design/images/gemini-color.svg?url";
import grokLogoUrl from "../../../../design/images/grok.svg?url";
import ollamaLogoUrl from "../../../../design/images/ollama.svg?url";
import openaiLogoUrl from "../../../../design/images/openai.svg?url";
import qwenLogoUrl from "../../../../design/images/qwen-color.svg?url";

type SettingsDomain = "appearance" | "general" | "models" | "mcp" | "skills" | "account";

interface SettingsScreenProps {
  ready: boolean;
  settingsDomain: string | null;
  settings: AppState["settings"];
  onDomainChange: (domain: SettingsDomain) => void;
  onBackToSession: () => void;
  onDeveloperInstructionsChange: (value: string) => void;
  onStartMcpChat: () => void;
  controller: SettingsControllerApi;
}

interface SettingsNavItem {
  key: SettingsDomain;
  label: string;
  icon: Parameters<typeof SessionIcon>[0]["name"];
}

interface ByokProviderDraftState {
  apiKey: string;
  baseUrl: string;
  version: string;
  primaryValue: string;
  primaryLabel: string;
}

interface McpExecutableDraftState {
  name: string;
  command: string;
  args: string;
  cwd: string;
}

interface ProviderEditDraftState {
  provider: ModelByokProviderContractState;
  apiKey: string;
  baseUrl: string;
  version: string;
}

interface McpAuthPresentation {
  label: string;
  tone: "is-ok" | "is-warn" | "is-neutral";
  detail: string;
  actionLabel: string | null;
}

interface ProviderStatusPresentation {
  label: string;
  tone: "is-ok" | "is-warn" | "is-neutral";
  detail: string | null;
}

const NAV_ITEMS: SettingsNavItem[] = [
  { key: "appearance", label: "Appearance", icon: "sparkles" },
  { key: "general", label: "General", icon: "settings" },
  { key: "models", label: "Models", icon: "cpu" },
  { key: "mcp", label: "MCP Servers", icon: "plug" },
  { key: "skills", label: "Skills", icon: "layers" },
  { key: "account", label: "Account", icon: "user" },
];

const MCP_PLUGIN_HUB_URL = "https://github.com/modelcontextprotocol/servers";

function normalizeDomain(domain: string | null): SettingsDomain {
  if (domain === "appearance" || domain === "models" || domain === "mcp" || domain === "skills" || domain === "account") {
    return domain;
  }
  return "general";
}

function capFirst(value: string): string {
  if (!value) {
    return value;
  }
  return value.slice(0, 1).toUpperCase() + value.slice(1);
}

function minutesLabel(windowDurationMins: number | null): string {
  if (!windowDurationMins || windowDurationMins <= 0) {
    return "--";
  }
  const mins = windowDurationMins;
  const week = 60 * 24 * 7;
  const day = 60 * 24;
  const hour = 60;
  if (mins % week === 0) {
    const n = mins / week;
    return `${n} week${n === 1 ? "" : "s"}`;
  }
  if (mins % day === 0) {
    const n = mins / day;
    return `${n} day${n === 1 ? "" : "s"}`;
  }
  if (mins % hour === 0) {
    const n = mins / hour;
    return `${n} hour${n === 1 ? "" : "s"}`;
  }
  return `${mins} min`;
}

function resetTimeLabel(windowDurationMins: number | null, timestamp: number | null): string {
  if (!timestamp) {
    return "--";
  }
  const date = new Date(timestamp);
  const useTime = windowDurationMins !== null && windowDurationMins <= 60 * 24;
  if (useTime) {
    return new Intl.DateTimeFormat("en-US", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(date);
  }
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(date);
}

function windowRightLabel(window: RateLimitWindow | null): string {
  if (!window) {
    return "--";
  }
  const pct = Math.round(window.usedPercent);
  return `${pct}% ${resetTimeLabel(window.windowDurationMins, window.resetsAt)}`;
}

function accountSummary(account: Account | null): string {
  if (!account) {
    return "Signed out";
  }
  if (account.type === "chatgpt") {
    return `${account.email} | ${capFirst(account.planType)}`;
  }
  return "API key auth";
}

function describeMcpAuthStatus(status: McpAuthStatus): McpAuthPresentation {
  switch (status) {
    case "oAuth":
      return {
        label: "Connected via OAuth",
        tone: "is-ok",
        detail: "OAuth handshake completed. Browser sign-in is no longer required.",
        actionLabel: null,
      };
    case "bearerToken":
      return {
        label: "Connected via token",
        tone: "is-ok",
        detail: "Credentials are already present in config or environment.",
        actionLabel: null,
      };
    case "unsupported":
      return {
        label: "No authentication",
        tone: "is-neutral",
        detail: "This server does not expose a login flow and can run without account auth.",
        actionLabel: null,
      };
    case "notLoggedIn":
    default:
      return {
        label: "Authentication required",
        tone: "is-warn",
        detail: "This server needs a user login before its authenticated tools can be used.",
        actionLabel: "Connect Account",
      };
  }
}

function creditsSummary(snapshot: RateLimitSnapshot | null): string | null {
  const credits = snapshot?.credits;
  if (!credits || !credits.hasCredits) {
    return null;
  }
  if (credits.unlimited) {
    return "Unlimited";
  }
  if (credits.balance && credits.balance.trim().length > 0) {
    return credits.balance;
  }
  return "Available";
}

function collectRateLimitRows(snapshot: RateLimitSnapshot | null): Array<{ left: string; right: string }> {
  if (!snapshot) {
    return [{ left: "--", right: "--" }];
  }
  const rows: Array<{ left: string; right: string }> = [];
  if (snapshot.primary) {
    rows.push({
      left: minutesLabel(snapshot.primary.windowDurationMins),
      right: windowRightLabel(snapshot.primary),
    });
  }
  if (snapshot.secondary) {
    rows.push({
      left: minutesLabel(snapshot.secondary.windowDurationMins),
      right: windowRightLabel(snapshot.secondary),
    });
  }
  const credits = creditsSummary(snapshot);
  if (credits) {
    rows.push({ left: "Credits", right: credits });
  }
  if (rows.length === 0) {
    rows.push({ left: "--", right: "--" });
  }
  return rows;
}

function rateLimitHeading(snapshot: RateLimitSnapshot | null, fallback: string): string {
  const limitName = snapshot?.limitName?.trim();
  if (limitName) {
    return limitName;
  }
  const plan = snapshot?.planType ? capFirst(snapshot.planType) : null;
  return plan ?? fallback;
}

function rateLimitSubheading(snapshot: RateLimitSnapshot | null): string | null {
  const parts: string[] = [];
  if (snapshot?.planType) {
    parts.push(`Plan ${capFirst(snapshot.planType)}`);
  }
  if (snapshot?.limitId) {
    parts.push(snapshot.limitId);
  }
  return parts.length > 0 ? parts.join(" | ") : null;
}

function vendorLogoSrc(vendor: string): string | null {
  const normalized = vendor.toLowerCase();
  switch (normalized) {
    case "anthropic":
      return claudeLogoUrl;
    case "openai":
      return openaiLogoUrl;
    case "deepseek":
      return deepseekLogoUrl;
    case "google":
      return geminiLogoUrl;
    case "xai":
      return grokLogoUrl;
    case "alibaba":
    case "qwen":
      return qwenLogoUrl;
    case "ollama":
      return ollamaLogoUrl;
    default:
      return null;
  }
}

function readMcpEnabled(settings: AppState["settings"], name: string): boolean {
  if (name === EMBEDDED_BROWSER_TOOL_NAME) {
    return isEmbeddedBrowserToolEnabled(settings.config);
  }
  const configRecord = settings.config as Record<string, unknown> | null;
  const mcpServers = (configRecord?.mcp_servers ?? null) as Record<string, unknown> | null;
  const server = (mcpServers?.[name] ?? null) as Record<string, unknown> | null;
  const enabled = server?.enabled;
  return typeof enabled === "boolean" ? enabled : true;
}

function buildDisplayedMcpServers(settings: AppState["settings"]) {
  const existing = settings.mcp.servers;
  if (existing.some((server) => server.name === EMBEDDED_BROWSER_TOOL_NAME)) {
    return existing;
  }
  return [
    {
      name: EMBEDDED_BROWSER_TOOL_NAME,
      authStatus: "unsupported" as const,
      tools: {
        [EMBEDDED_BROWSER_TOOL_NAME]: EMBEDDED_BROWSER_DYNAMIC_TOOL_SPEC,
      },
      resources: [],
      resourceTemplates: [],
    },
    ...existing,
  ];
}

function describeDisplayedMcpServer(server: AppState["settings"]["mcp"]["servers"][number]): McpAuthPresentation {
  if (server.name === EMBEDDED_BROWSER_TOOL_NAME) {
    return {
      label: "Built-in desktop tool",
      tone: "is-ok",
      detail: "Exposes the embedded browser to the agent as a single high-capability tool.",
      actionLabel: null,
    };
  }
  return describeMcpAuthStatus(server.authStatus);
}

function escapeTomlString(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

function readEnvValue(content: string, keys: readonly string[]): string {
  for (const rawLine of content.split(/\r?\n/)) {
    const match = rawLine.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!match) {
      continue;
    }
    const key = match[1];
    if (!key || !keys.includes(key)) {
      continue;
    }
    const rawValue = match[2]?.trim() ?? "";
    if (!rawValue) {
      return "";
    }
    if (rawValue.startsWith("\"") && rawValue.endsWith("\"")) {
      const inner = rawValue.slice(1, -1);
      return inner.replace(/\\"/g, "\"").replace(/\\\\/g, "\\");
    }
    if (rawValue.startsWith("'") && rawValue.endsWith("'")) {
      return rawValue.slice(1, -1);
    }
    return rawValue;
  }
  return "";
}

function upsertEnvValue(content: string, key: string, value: string): string {
  const normalizedValue = value.trim();
  const lines = content.length > 0 ? content.split(/\r?\n/) : [];
  const entry = `${key} = "${escapeTomlString(normalizedValue)}"`;
  const index = lines.findIndex((line) => new RegExp(`^\\s*${key}\\s*=`).test(line));

  if (!normalizedValue) {
    if (index < 0) {
      return content;
    }
    const nextLines = [...lines.slice(0, index), ...lines.slice(index + 1)];
    return nextLines.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd();
  }

  if (index >= 0) {
    const nextLines = [...lines];
    nextLines[index] = entry;
    return nextLines.join("\n");
  }

  const nextLines = [...lines];
  if (nextLines.length > 0 && nextLines[nextLines.length - 1]?.trim().length !== 0) {
    nextLines.push("");
  }
  nextLines.push(entry);
  return nextLines.join("\n");
}

function updateProviderDraft(
  content: string,
  provider: ModelByokProviderContractState,
  patch: Partial<Pick<ByokProviderDraftState, "apiKey" | "baseUrl" | "version">>,
): string {
  let next = content;
  if (provider.apiKeyEnvKeys.length > 0 && typeof patch.apiKey === "string") {
    next = upsertEnvValue(next, provider.apiKeyEnvKeys[0], patch.apiKey);
  }
  if (provider.baseUrlEnvKeys.length > 0 && typeof patch.baseUrl === "string") {
    next = upsertEnvValue(next, provider.baseUrlEnvKeys[0], patch.baseUrl);
  }
  if (provider.versionEnvKeys.length > 0 && typeof patch.version === "string") {
    next = upsertEnvValue(next, provider.versionEnvKeys[0], patch.version);
  }
  return next;
}

function readProviderDraft(content: string, provider: ModelByokProviderContractState): ByokProviderDraftState {
  const apiKey = readEnvValue(content, provider.apiKeyEnvKeys);
  const baseUrl = readEnvValue(content, provider.baseUrlEnvKeys);
  const version = readEnvValue(content, provider.versionEnvKeys);
  const usesApiKeyPrimary = provider.requiresApiKey || provider.apiKeyEnvKeys.length > 0;
  return {
    apiKey,
    baseUrl,
    version,
    primaryValue: usesApiKeyPrimary ? apiKey : baseUrl,
    primaryLabel: usesApiKeyPrimary ? "API Key" : "Base URL",
  };
}

function providerConfigured(
  provider: ModelByokProviderContractState,
  draft: ByokProviderDraftState,
): boolean {
  const hasApiKey = !provider.requiresApiKey || draft.apiKey.trim().length > 0;
  const hasBaseUrl = !provider.requiresBaseUrl || draft.baseUrl.trim().length > 0;
  return hasApiKey && hasBaseUrl;
}

function providerPrimarySummary(
  provider: ModelByokProviderContractState,
  draft: ByokProviderDraftState,
): string {
  const usesApiKeyPrimary = provider.requiresApiKey || provider.apiKeyEnvKeys.length > 0;
  if (usesApiKeyPrimary) {
    return draft.apiKey.trim().length > 0 ? "Configured" : "Not configured";
  }
  return draft.baseUrl.trim() || "Not configured";
}

function collectProviderFacts(
  provider: ModelByokProviderContractState,
  draft: ByokProviderDraftState,
): Array<{ label: string; value: string }> {
  const facts: Array<{ label: string; value: string }> = [];
  if (provider.apiKeyEnvKeys.length > 0) {
    facts.push({ label: "Env", value: provider.apiKeyEnvKeys[0] ?? "--" });
  }
  if (draft.baseUrl.trim().length > 0) {
    facts.push({ label: "Base URL", value: draft.baseUrl.trim() });
  }
  if (draft.version.trim().length > 0) {
    facts.push({ label: "Version", value: draft.version.trim() });
  }
  return facts.slice(0, 3);
}

function describeProviderStatus(
  configured: boolean,
  verify: AppState["settings"]["modelsByok"]["providerVerify"][string] | null,
): ProviderStatusPresentation {
  if (!configured) {
    return {
      label: "Missing credentials",
      tone: "is-warn",
      detail: "Add the required credentials before verification can run.",
    };
  }
  if (verify?.verifying) {
    return {
      label: "Verifying...",
      tone: "is-neutral",
      detail: "Checking the upstream endpoint with the active environment file.",
    };
  }
  if (verify?.ok === true) {
    return {
      label: "Verified",
      tone: "is-ok",
      detail: verify.lastCheckedAt ? `Checked ${new Date(verify.lastCheckedAt).toLocaleString()}` : null,
    };
  }
  if (verify?.ok === false) {
    return {
      label: verify.status ? `Verify failed (${verify.status})` : "Verify failed",
      tone: "is-warn",
      detail: verify.message ?? "The provider endpoint rejected the verification request.",
    };
  }
  return {
    label: "Ready to verify",
    tone: "is-neutral",
    detail: "Credentials are present. Run Verify to probe the configured endpoint.",
  };
}

function SettingsNav({
  active,
  onDomainChange,
}: {
  active: SettingsDomain;
  onDomainChange: (domain: SettingsDomain) => void;
}) {
  return (
    <aside className="settings-nav">
      <div className="settings-nav__title">Settings</div>
      <nav className="settings-nav__card" aria-label="Settings navigation">
        {NAV_ITEMS.map((item) => {
          const selected = item.key === active;
          return (
            <button
              key={item.key}
              type="button"
              className={`settings-nav__item${selected ? " is-selected" : ""}`}
              onClick={() => onDomainChange(item.key)}
              aria-current={selected ? "page" : undefined}
            >
              <SessionIcon name={item.icon} className="settings-nav__icon" />
              <span className="settings-nav__label">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </aside>
  );
}

function SettingsHeaderDefault({
  title,
  note,
  onReload,
  reloadDisabled,
}: {
  title: string;
  note: string | null;
  onReload: () => void;
  reloadDisabled: boolean;
}) {
  return (
    <header className="settings-header">
      <div className="settings-header__title">{title}</div>
      <div className="settings-header__right">
        <div className="settings-header__status">
          <SessionIcon name="check" size={12} className="settings-header__status-icon" />
          <span className="settings-header__status-text">{note ?? "Ready"}</span>
        </div>
        <button
          type="button"
          className="settings-header__reload"
          disabled={reloadDisabled}
          onClick={onReload}
        >
          <SessionIcon name="refresh-cw" className="settings-header__reload-icon" />
          <span>Reload</span>
        </button>
      </div>
    </header>
  );
}

export function SkillsSettingsHeader({
  onForceRescan,
  forceRescanDisabled,
  onReload,
  reloadDisabled,
}: {
  onForceRescan: () => void;
  forceRescanDisabled: boolean;
  onReload: () => void;
  reloadDisabled: boolean;
}) {
  return (
    <header className="settings-header settings-header--skills">
      <div className="settings-header__title">Skills</div>
      <div className="settings-header__right">
        <button
          type="button"
          className="settings-header__pill settings-header__pill--outline"
          disabled={forceRescanDisabled}
          onClick={onForceRescan}
        >
          <SessionIcon name="scan" className="settings-header__pill-icon" />
          <span>Force rescan</span>
        </button>
        <button
          type="button"
          className="settings-header__pill"
          disabled={reloadDisabled}
          onClick={onReload}
        >
          <SessionIcon name="refresh-cw" className="settings-header__pill-icon" />
          <span>Reload</span>
        </button>
      </div>
    </header>
  );
}

function McpSettingsBody({
  settings,
  controller,
  onStartMcpChat,
}: {
  settings: AppState["settings"];
  controller: SettingsControllerApi;
  onStartMcpChat: () => void;
}) {
  const servers = useMemo(() => buildDisplayedMcpServers(settings), [settings]);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [draft, setDraft] = useState<McpExecutableDraftState>({
    name: "",
    command: "",
    args: "",
    cwd: "",
  });

  const handleAddLocalExecutable = () => {
    setDraft({
      name: "",
      command: "",
      args: "",
      cwd: "",
    });
    setDialogError(null);
    setDialogOpen(true);
  };

  return (
    <div className="settings-body settings-body--mcp">
      <p className="settings-desc">
        Model Context Protocol (MCP) servers extend Codex by providing external tools and context.
      </p>

      {Object.entries(settings.mcp.oauthPendingByServer).some(([, pending]) => pending) ||
      Object.keys(settings.mcp.oauthLatestByServer).length > 0 ? (
        <div className="settings-notices settings-notices--mcp">
          {Object.entries(settings.mcp.oauthPendingByServer)
            .filter(([, pending]) => pending)
            .map(([name]) => (
              <McpOauthInProgressCard
                key={`oauth-pending-${name}`}
                name={name}
                authorizationUrl="(opening browser...)"
              />
            ))}
          {Object.values(settings.mcp.oauthLatestByServer).map((item) => (
            <McpOauthCompletedCard
              key={`oauth-latest-${item.name}`}
              name={item.name}
              success={item.success}
              error={item.error}
              onDone={() => controller.dismissMcpOauth(item.name)}
            />
          ))}
        </div>
      ) : null}

      <div className="mcp-list">
        {servers.map((server) => {
          const enabled = readMcpEnabled(settings, server.name);
          const auth = describeDisplayedMcpServer(server);
          const title = server.name === EMBEDDED_BROWSER_TOOL_NAME ? EMBEDDED_BROWSER_DISPLAY_NAME : server.name;
          return (
            <section key={server.name} className="mcp-card">
              <div className="mcp-card__left">
                <div className="mcp-card__icon-bg">
                  <SessionIcon name="plug" size={20} className="mcp-card__icon" />
                </div>
                <div className="mcp-card__meta">
                  <div className="mcp-card__title-row">
                    <div className="mcp-card__title">{title}</div>
                    <div className={`mcp-card__status ${auth.tone}`}>
                      <span className={`mcp-card__status-dot ${auth.tone}`} aria-hidden="true" />
                      <span>{auth.label}</span>
                    </div>
                  </div>
                  <div className="mcp-card__desc">
                    {Object.keys(server.tools ?? {}).length} tools | {server.resources.length} resources | {server.resourceTemplates.length} templates
                  </div>
                  <div className="mcp-card__auth-detail">{auth.detail}</div>
                </div>
              </div>
              <div className="mcp-card__right">
                <button
                  type="button"
                  className={`toggle36${enabled ? " is-on" : ""}`}
                  aria-pressed={enabled ? "true" : "false"}
                  onClick={() =>
                    void (server.name === EMBEDDED_BROWSER_TOOL_NAME
                      ? controller.setEmbeddedBrowserToolEnabled(!enabled)
                      : controller.setMcpServerEnabled(server.name, !enabled))
                  }
                >
                  <span className="toggle36__knob" />
                </button>
                {auth.actionLabel ? (
                  <button
                    type="button"
                    className="secondary-btn"
                    onClick={() => void controller.loginMcpServerOauth(server.name)}
                  >
                    {auth.actionLabel}
                  </button>
                ) : null}
              </div>
            </section>
          );
        })}
      </div>

      <section className="help-block">
        <div className="help-row">
          <div className="help-icon-bg">
            <SessionIcon name="lightbulb" size={20} className="help-icon" />
          </div>
          <div className="help-text">
            <div className="help-title">Need more MCP servers?</div>
            <div className="help-desc">
              Install official servers from the community or add a local executable entry.
            </div>
          </div>
          <div className="help-actions">
            <button
              type="button"
              className="secondary-btn"
              onClick={() => void window.codex.openExternal(MCP_PLUGIN_HUB_URL)}
            >
              <SessionIcon name="compass" />
              Browse Plugin Hub
            </button>
            <button type="button" className="secondary-btn" onClick={onStartMcpChat}>
              <SessionIcon name="sparkles" />
              Build via Chat
            </button>
            <button
              type="button"
              className="secondary-btn secondary-btn--muted"
              onClick={handleAddLocalExecutable}
            >
              <SessionIcon name="folder-plus" />
              Add Local Executable
            </button>
          </div>
        </div>
      </section>

      <ModalDialog
        open={dialogOpen}
        title="Add local MCP executable"
        description="Register a local command-backed MCP server in config."
        onClose={() => {
          if (!submitting) {
            setDialogOpen(false);
            setDialogError(null);
          }
        }}
      >
        <form
          className="modal-form"
          onSubmit={(event) => {
            event.preventDefault();
            const name = draft.name.trim();
            const command = draft.command.trim();
            if (!name || !command) {
              setDialogError("Server name and command are required.");
              return;
            }
            const args = draft.args
              .split(" ")
              .map((value) => value.trim())
              .filter((value) => value.length > 0);
            setSubmitting(true);
            setDialogError(null);
            void controller
              .addMcpLocalExecutableServer({
                name,
                command,
                args,
                cwd: draft.cwd.trim() || null,
              })
              .then(() => {
                setDialogOpen(false);
              })
              .catch((error) => {
                setDialogError(parseErrorMessage(error));
              })
              .finally(() => {
                setSubmitting(false);
              });
          }}
        >
          <label className="modal-field">
            <span className="modal-field__label">Server name</span>
            <input
              className="modal-input"
              value={draft.name}
              onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))}
              placeholder="github"
              autoFocus
            />
          </label>
          <label className="modal-field">
            <span className="modal-field__label">Executable command</span>
            <input
              className="modal-input"
              value={draft.command}
              onChange={(event) => setDraft((current) => ({ ...current, command: event.target.value }))}
              placeholder="npx"
            />
          </label>
          <label className="modal-field">
            <span className="modal-field__label">Arguments</span>
            <input
              className="modal-input"
              value={draft.args}
              onChange={(event) => setDraft((current) => ({ ...current, args: event.target.value }))}
              placeholder="-y @modelcontextprotocol/server-github"
            />
          </label>
          <label className="modal-field">
            <span className="modal-field__label">Working directory</span>
            <input
              className="modal-input"
              value={draft.cwd}
              onChange={(event) => setDraft((current) => ({ ...current, cwd: event.target.value }))}
              placeholder="Optional"
            />
          </label>
          {dialogError ? <p className="error">{dialogError}</p> : null}
          <div className="modal-actions">
            <button
              type="button"
              className="secondary-btn"
              disabled={submitting}
              onClick={() => {
                setDialogOpen(false);
                setDialogError(null);
              }}
            >
              Cancel
            </button>
            <button type="submit" className="secondary-btn secondary-btn--primary" disabled={submitting}>
              {submitting ? "Saving..." : "Save server"}
            </button>
          </div>
        </form>
      </ModalDialog>

      {settings.mcp.error ? <p className="error">{settings.mcp.error}</p> : null}
    </div>
  );
}

function ModelsSettingsBody({
  settings,
  controller,
}: {
  settings: AppState["settings"];
  controller: SettingsControllerApi;
}) {
  const rateLimits = settings.accountRateLimits.rateLimits;
  const byok = settings.modelsByok;
  const account = settings.account.account;
  const officialRateRows = collectRateLimitRows(rateLimits);
  const officialRateHeading = rateLimitHeading(rateLimits, "Account Rate Limits");
  const officialRateSubheading = rateLimitSubheading(rateLimits);
  const [editDraft, setEditDraft] = useState<ProviderEditDraftState | null>(null);
  const [advancedEditorOpen, setAdvancedEditorOpen] = useState(false);

  return (
    <div className="settings-body settings-body--models">
      <section className="models-section">
        <div className="models-section__header">
          <div className="models-section__title">Official Codex Services</div>
        </div>

        <div className="official-card">
          <div className="official-card__left">
            <div className="official-card__logo-bg">
              <img className="official-card__logo" alt="OpenAI" src={openaiLogoUrl} />
            </div>
            <div className="official-card__meta">
              <div className="official-card__name">Connect Identity (OpenAI)</div>
              <div className="official-card__sub">{accountSummary(account)}</div>
            </div>
          </div>

          <div className="official-card__rate">
            <div className="official-card__rate-label">{officialRateHeading}</div>
            {officialRateSubheading ? <div className="official-card__rate-note">{officialRateSubheading}</div> : null}
            <div className="official-card__rate-rows">
              {officialRateRows.map((row) => (
                <div key={`${row.left}-${row.right}`} className="official-card__rate-row">
                  <span className="official-card__rate-left">{row.left}</span>
                  <span className="official-card__rate-right">{row.right}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="official-card__right">
            {account ? (
              <button
                type="button"
                className="secondary-btn secondary-btn--large"
                disabled={settings.account.loginPending}
                onClick={() => void controller.logoutAccount()}
              >
                Sign Out
              </button>
            ) : (
              <button
                type="button"
                className="secondary-btn secondary-btn--large"
                disabled={settings.account.loginPending}
                onClick={() => void controller.startAccountBrowserLogin()}
              >
                Sign In via Browser
              </button>
            )}
          </div>
        </div>
        {settings.account.lastLoginError ? <p className="error">{settings.account.lastLoginError}</p> : null}
      </section>

      <section className="models-section">
        <div className="models-section__header">
          <div className="models-section__title">Bring Your Own Key (BYOK)</div>
          <div className="models-section__desc">
            Save updates, then apply the selected environment file to switch gateway runtime credentials.
          </div>
        </div>

        <div className="generic-actions">
          <select
            className="generic-select"
            value={byok.selectedFileName}
            onChange={(event) => void controller.selectModelsByokFile(event.target.value)}
          >
            {byok.files.map((file) => (
              <option key={file.fileName} value={file.fileName}>
                {file.fileName}
                {file.fileName === byok.activeFileName ? " (active)" : ""}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="secondary-btn"
            disabled={byok.saving}
            onClick={() => void controller.saveModelsByok()}
          >
            Save file
          </button>
          <button
            type="button"
            className="secondary-btn secondary-btn--primary"
            disabled={byok.switchingActive}
            onClick={() => void controller.applyModelsByokActiveFile(byok.selectedFileName)}
          >
            Apply active file
          </button>
        </div>

        <div className="models-file-summary">
          <span>Selected file: {byok.selectedFileName}</span>
          <span>Active file: {byok.activeFileName ?? "--"}</span>
        </div>

        <div className="provider-list">
          {byok.supportedProviders.map((provider) => {
            const logo = vendorLogoSrc(provider.vendor);
            const verify = byok.providerVerify[provider.vendor] ?? null;
            const draft = readProviderDraft(byok.contentDraft, provider);
            const configured = providerConfigured(provider, draft);
            const providerStatus = describeProviderStatus(configured, verify);
            const providerFacts = collectProviderFacts(provider, draft);
            const primarySummary = providerPrimarySummary(provider, draft);

            return (
              <div key={provider.vendor} className="provider-row">
                <div className="provider-row__left">
                  <div className="provider-row__logo">
                    {logo ? <img alt={provider.displayName} src={logo} /> : null}
                  </div>
                  <div>
                    <div className="provider-row__title">{provider.displayName}</div>
                    <div className="muted">
                      {provider.defaultModelSlug} | {provider.wireApi}
                    </div>
                  </div>
                </div>

                <div className="provider-row__center">
                  <div className="provider-row__summary">
                    <span className="provider-row__summary-label">{draft.primaryLabel}</span>
                    <span className={`provider-row__summary-value${configured ? "" : " is-empty"}`}>
                      {primarySummary}
                    </span>
                  </div>
                  {providerFacts.length > 0 ? (
                    <div className="provider-row__facts">
                      {providerFacts.map((fact) => (
                        <div key={`${provider.vendor}-${fact.label}`} className="provider-row__fact">
                          <span className="provider-row__fact-label">{fact.label}</span>
                          <span className="provider-row__fact-value">{fact.value}</span>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>

                <div className="provider-row__right">
                  <span className={`provider-row__connected ${providerStatus.tone}`}>
                    {providerStatus.label}
                  </span>
                  {providerStatus.detail ? <div className="provider-row__detail">{providerStatus.detail}</div> : null}
                  <div className="provider-row__actions">
                    <button
                      type="button"
                      className="action-btn"
                      onClick={() =>
                        setEditDraft({
                          provider,
                          apiKey: draft.apiKey,
                          baseUrl: draft.baseUrl,
                          version: draft.version,
                        })
                      }
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className="action-btn"
                      disabled={(verify?.verifying ?? false) || !configured}
                      onClick={() => void controller.verifyModelsByokProvider(provider.vendor, provider.defaultModelSlug)}
                    >
                      {verify?.verifying ? "Verifying..." : "Verify"}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="models-advanced">
          <button
            type="button"
            className="models-advanced__toggle"
            aria-expanded={advancedEditorOpen ? "true" : "false"}
            onClick={() => setAdvancedEditorOpen((value) => !value)}
          >
            <span>Advanced environment file</span>
            <SessionIcon
              name="chevron-right"
              className={`models-advanced__chevron${advancedEditorOpen ? " is-open" : ""}`}
            />
          </button>
          {advancedEditorOpen ? (
            <div className="models-advanced__editor">
              <div className="models-advanced__hint">
                Use this only for raw `.env` edits that are not covered by the provider cards above.
              </div>
              <textarea
                className="generic-textarea"
                value={byok.contentDraft}
                onChange={(event) => controller.setModelsByokDraft(event.target.value)}
              />
            </div>
          ) : null}
        </div>
        <ModalDialog
          open={editDraft !== null}
          title={editDraft ? `Edit ${editDraft.provider.displayName}` : "Edit provider"}
          description={editDraft ? editDraft.provider.defaultModelSlug : undefined}
          onClose={() => setEditDraft(null)}
        >
          {editDraft ? (
            <form
              className="modal-form"
              onSubmit={(event) => {
                event.preventDefault();
                controller.setModelsByokDraft(
                  updateProviderDraft(byok.contentDraft, editDraft.provider, {
                    apiKey: editDraft.apiKey,
                    baseUrl: editDraft.baseUrl,
                    version: editDraft.version,
                  }),
                );
                setEditDraft(null);
              }}
            >
              {editDraft.provider.apiKeyEnvKeys.length > 0 ? (
                <label className="modal-field">
                  <span className="modal-field__label">API key</span>
                  <input
                    className="modal-input"
                    type="password"
                    value={editDraft.apiKey}
                    onChange={(event) =>
                      setEditDraft((current) => (current ? { ...current, apiKey: event.target.value } : current))
                    }
                    autoFocus
                  />
                </label>
              ) : null}
              {editDraft.provider.baseUrlEnvKeys.length > 0 ? (
                <label className="modal-field">
                  <span className="modal-field__label">Base URL</span>
                  <input
                    className="modal-input"
                    value={editDraft.baseUrl}
                    onChange={(event) =>
                      setEditDraft((current) => (current ? { ...current, baseUrl: event.target.value } : current))
                    }
                    autoFocus={editDraft.provider.apiKeyEnvKeys.length === 0}
                  />
                </label>
              ) : null}
              {editDraft.provider.versionEnvKeys.length > 0 ? (
                <label className="modal-field">
                  <span className="modal-field__label">Version</span>
                  <input
                    className="modal-input"
                    value={editDraft.version}
                    onChange={(event) =>
                      setEditDraft((current) => (current ? { ...current, version: event.target.value } : current))
                    }
                  />
                </label>
              ) : null}
              <div className="modal-actions">
                <button type="button" className="secondary-btn" onClick={() => setEditDraft(null)}>
                  Cancel
                </button>
                <button type="submit" className="secondary-btn secondary-btn--primary">
                  Apply
                </button>
              </div>
            </form>
          ) : null}
        </ModalDialog>
        {byok.error ? <p className="error">{byok.error}</p> : null}
      </section>
    </div>
  );
}

export function SkillsSettingsBody({
  settings,
  controller,
  currentCwd,
}: {
  settings: AppState["settings"];
  controller: SettingsControllerApi;
  currentCwd: string | null;
}) {
  const [extraOpen, setExtraOpen] = useState(false);
  const scanTargets = settings.skills.scanTargets;
  const primaryTarget = scanTargets.find((target) => target.cwd === currentCwd) ?? scanTargets[0] ?? null;
  const extraRoots = primaryTarget?.extraUserRoots ?? [];
  const entries = settings.skills.data;

  return (
    <div className="settings-body settings-body--skills">
      <div className="skills-intro">
        Skills are local workflows discovered from disk per workspace. Enable or disable them to control which tools Codex can invoke.
      </div>

      <section className="skills-section">
        <div className="skills-section__header">
          <div className="skills-section__title">Workspace</div>
          <div className="skills-section__desc">Skills are discovered from disk for the current workspace.</div>
        </div>

        <div className="scan-card">
          <div className="scan-card__block">
            <div className="scan-cwd-header">
              <SessionIcon name="folder" className="scan-cwd-header__icon" />
              <div className="scan-cwd-header__text">Current workspace (cwd): {currentCwd ?? "--"}</div>
            </div>
            <div className="scan-cwd-hint">Click to view paths. Edit config to change scan roots.</div>
          </div>

          <button
            type="button"
            className="extra-roots-summary"
            onClick={() => setExtraOpen((value) => !value)}
            aria-expanded={extraOpen ? "true" : "false"}
          >
            <span className="extra-roots-summary__left">Extra roots</span>
            <span className="extra-roots-summary__right">
              <span className="extra-roots-summary__count">{extraRoots.length} configured</span>
              <SessionIcon
                name="chevron-right"
                className={`extra-roots-summary__chev${extraOpen ? " is-open" : ""}`}
              />
            </span>
          </button>

          <div className={`extra-roots-details${extraOpen ? " is-open" : ""}`}>
            {extraRoots.length === 0 ? <div className="muted">No extra roots configured.</div> : null}
            {extraRoots.map((root) => (
              <div key={root} className="extra-roots-details__path">
                {root}
              </div>
            ))}
            <div className="extra-roots-details__hint">(Edit in config: skills/list perCwdExtraUserRoots)</div>
          </div>
        </div>
      </section>

      <section className="skills-section">
        <div className="skills-section__header">
          <div className="skills-section__title">Skills</div>
          <div className="skills-section__desc">Shown per workspace. Toggle applies by exact skill path.</div>
        </div>

        <div className="skills-groups">
          {entries
            .filter((entry) => !currentCwd || entry.cwd === currentCwd)
            .map((entry) => (
              <div key={entry.cwd} className="cwd-group">
                <div className="cwd-group__header">
                  <div className="cwd-group__left">
                    <SessionIcon name="folder" className="cwd-group__icon" />
                    <div className="cwd-group__cwd">{entry.cwd}</div>
                  </div>
                  <div className="cwd-group__badges">
                    <span className="badge-pill">{entry.skills.length} skills</span>
                    {entry.errors.length > 0 ? <span className="badge-pill">{entry.errors.length} error</span> : null}
                  </div>
                </div>

                {entry.errors.length > 0 ? (
                  <div className="errors-block">
                    <div className="errors-block__title-row">
                      <SessionIcon name="shield-alert" className="errors-block__icon" />
                      <div className="errors-block__title">Scan error</div>
                    </div>
                    {entry.errors.slice(0, 2).map((err) => (
                      <div key={err.path} className="errors-block__line">
                        {err.path}: {err.message}
                      </div>
                    ))}
                  </div>
                ) : null}

                <div className="skill-rows">
                  {entry.skills.map((skill) => (
                    <div key={skill.path} className="skill-row">
                      <div className="skill-row__meta">
                        <div className="skill-row__title">{skill.name}</div>
                        <div className="skill-row__desc">{skill.description}</div>
                        <div className="skill-row__path">
                          {skill.scope} / {skill.path}
                        </div>
                      </div>
                      <button
                        type="button"
                        className={`toggle36${skill.enabled ? " is-on" : ""}`}
                        aria-pressed={skill.enabled ? "true" : "false"}
                        disabled={settings.skills.writingByPath[skill.path] === true}
                        onClick={() => void controller.setSkillEnabled(skill.path, !skill.enabled)}
                      >
                        <span className="toggle36__knob" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ))}
        </div>

        {settings.skills.error ? <p className="error">{settings.skills.error}</p> : null}
      </section>
    </div>
  );
}

function SettingsGeneral({
  settings,
  controller,
  onDeveloperInstructionsChange,
}: {
  settings: AppState["settings"];
  controller: SettingsControllerApi;
  onDeveloperInstructionsChange: (value: string) => void;
}) {
  return (
    <div className="settings-body settings-body--general">
      <section className="generic-card settings-general__hero">
        <div className="settings-general__hero-header">
          <div>
            <div className="generic-card__title">Developer instructions</div>
            <p className="settings-desc">
              These instructions are prepended to future turns. Use them for project conventions, coding standards, and collaboration rules you want Codex to keep following.
            </p>
          </div>
          <div className="settings-general__meta">
            <span className="settings-general__meta-pill">Origin {settings.originHint ?? "--"}</span>
            <span className="settings-general__meta-pill">Version {settings.configVersionHint ?? "--"}</span>
          </div>
        </div>

        <div className="settings-general__tips">
          <div className="settings-general__tip">
            <div className="settings-general__tip-title">Keep it operational</div>
            <div className="settings-general__tip-body">Prefer concrete rules like testing expectations, review bar, and repo-specific patterns.</div>
          </div>
          <div className="settings-general__tip">
            <div className="settings-general__tip-title">Avoid prompt noise</div>
            <div className="settings-general__tip-body">Skip one-off requests and schedule details here. Save only defaults that should apply to many future turns.</div>
          </div>
        </div>
      </section>

      <section className="generic-card settings-general__editor-card">
        <div className="settings-general__editor-header">
          <div className="generic-card__title">Instruction editor</div>
          <div className="settings-general__editor-note">
            {settings.developerInstructionsDraft.trim().length > 0
              ? `${settings.developerInstructionsDraft.trim().length} characters`
              : "No instructions saved yet"}
          </div>
        </div>
        <textarea
          className="generic-textarea settings-general__textarea"
          value={settings.developerInstructionsDraft}
          placeholder="Example: Always explain risky changes, preserve existing design system patterns, and prefer unit tests for reducers and controllers."
          onChange={(event) => onDeveloperInstructionsChange(event.target.value)}
        />
        <div className="settings-general__footer">
          <div className="settings-general__status">
            {settings.saveNote ? <span className="settings-general__status-note">{settings.saveNote}</span> : <span className="muted">Changes apply to future turns after you save.</span>}
          </div>
          <div className="generic-actions">
            <button type="button" className="secondary-btn" onClick={() => void controller.loadSettingsConfig()}>
              Reload
            </button>
            <button
              type="button"
              className="secondary-btn secondary-btn--primary"
              onClick={() => void controller.saveDeveloperInstructions()}
            >
              Save
            </button>
          </div>
        </div>
      </section>
      {settings.error ? <p className="error">{settings.error}</p> : null}
    </div>
  );
}

function AccountSettingsBody({
  settings,
  controller,
}: {
  settings: AppState["settings"];
  controller: SettingsControllerApi;
}) {
  const account = settings.account.account;
  const currentRateLimits = settings.accountRateLimits.rateLimits;
  const rateLimitSnapshots = useMemo(() => {
    const snapshots: Array<{ key: string; snapshot: RateLimitSnapshot }> = [];
    const seen = new Set<string>();
    if (currentRateLimits) {
      const currentKey = currentRateLimits.limitId ?? "__current__";
      seen.add(currentKey);
      snapshots.push({ key: currentKey, snapshot: currentRateLimits });
    }
    for (const [limitId, snapshot] of Object.entries(settings.accountRateLimits.rateLimitsByLimitId)) {
      if (!snapshot || seen.has(limitId)) {
        continue;
      }
      seen.add(limitId);
      snapshots.push({ key: limitId, snapshot });
    }
    return snapshots;
  }, [currentRateLimits, settings.accountRateLimits.rateLimitsByLimitId]);

  return (
    <div className="settings-body settings-body--account">
      <section className="generic-card">
        <div className="generic-card__title">Identity</div>
        <div className="toolcall-card__sub">Auth mode: {settings.account.authMode ?? "--"}</div>
        <div className="toolcall-card__sub">Account: {accountSummary(account)}</div>
        <div className="toolcall-card__sub">
          Requires OpenAI auth: {settings.account.requiresOpenaiAuth ? "true" : "false"}
        </div>
        <div className="generic-actions">
          <button type="button" className="secondary-btn" onClick={() => void controller.loadAccount()}>
            Refresh
          </button>
          {account ? (
            <button
              type="button"
              className="secondary-btn secondary-btn--primary"
              disabled={settings.account.loginPending}
              onClick={() => void controller.logoutAccount()}
            >
              Sign Out
            </button>
          ) : (
            <button
              type="button"
              className="secondary-btn secondary-btn--primary"
              disabled={settings.account.loginPending}
              onClick={() => void controller.startAccountBrowserLogin()}
            >
              Sign In via Browser
            </button>
          )}
        </div>
      </section>

      <section className="generic-card">
        <div className="generic-card__title">Rate limits</div>
        <div className="account-rate-limit-list">
          {(rateLimitSnapshots.length > 0 ? rateLimitSnapshots : [{ key: "__empty__", snapshot: null }]).map((entry) => {
            const snapshot = entry.snapshot;
            const heading = rateLimitHeading(snapshot, "Current account");
            const subheading = rateLimitSubheading(snapshot);
            const rows = collectRateLimitRows(snapshot);
            return (
              <div key={entry.key} className="account-rate-limit-card">
                <div className="account-rate-limit-card__header">
                  <div className="account-rate-limit-card__title">{heading}</div>
                  {subheading ? <div className="account-rate-limit-card__sub">{subheading}</div> : null}
                </div>
                <div className="account-rate-limit-card__rows">
                  {rows.map((row) => (
                    <div key={`${entry.key}-${row.left}-${row.right}`} className="account-rate-limit-card__row">
                      <span className="account-rate-limit-card__left">{row.left}</span>
                      <span className="account-rate-limit-card__right">{row.right}</span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
        <div className="generic-actions">
          <button type="button" className="secondary-btn" onClick={() => void controller.loadAccountRateLimits()}>
            Refresh limits
          </button>
        </div>
      </section>

      {settings.account.lastLoginError ? <p className="error">{settings.account.lastLoginError}</p> : null}
      {settings.account.error ? <p className="error">{settings.account.error}</p> : null}
      {settings.accountRateLimits.error ? <p className="error">{settings.accountRateLimits.error}</p> : null}
    </div>
  );
}

export function SettingsScreen({
  ready,
  settingsDomain,
  settings,
  onDomainChange,
  onBackToSession,
  onDeveloperInstructionsChange,
  onStartMcpChat,
  controller,
}: SettingsScreenProps) {
  const activeDomain = normalizeDomain(settingsDomain);
  const loadSettingsConfig = controller.loadSettingsConfig;
  const loadMcpServers = controller.loadMcpServers;
  const loadModelsByok = controller.loadModelsByok;
  const loadAccount = controller.loadAccount;
  const loadAccountRateLimits = controller.loadAccountRateLimits;
  const loadSkills = controller.loadSkills;
  const loadAppearance = controller.loadAppearance;
  const title = capFirst(activeDomain === "mcp" ? "MCP Servers" : activeDomain);
  const note = useMemo(() => {
    if (activeDomain === "appearance") {
      return settings.appearance.saveNote;
    }
    if (activeDomain === "mcp") {
      return settings.mcp.saveNote;
    }
    return settings.saveNote;
  }, [activeDomain, settings.appearance.saveNote, settings.mcp.saveNote, settings.saveNote]);

  useEffect(() => {
    if (activeDomain === "general" && settings.config === null && !settings.loading && !settings.error) {
      if (!ready) {
        return;
      }
      void loadSettingsConfig();
    }
    if (
      activeDomain === "appearance" &&
      settings.appearance.lastLoadedAt === null &&
      !settings.appearance.loading
    ) {
      void loadAppearance();
    }
    if (activeDomain === "mcp" && settings.mcp.lastLoadedAt === null && !settings.mcp.loading && !settings.mcp.error) {
      if (!ready) {
        return;
      }
      void loadMcpServers();
    }
    if (activeDomain === "models" && settings.modelsByok.supportedProviders.length === 0 && !settings.modelsByok.loading) {
      if (!ready) {
        return;
      }
      void loadModelsByok();
    }
    if (
      (activeDomain === "models" || activeDomain === "account") &&
      settings.account.lastLoadedAt === null &&
      !settings.account.loading
    ) {
      if (!ready) {
        return;
      }
      void loadAccount();
    }
    if (
      (activeDomain === "models" || activeDomain === "account") &&
      !settings.accountRateLimits.loading &&
      !settings.accountRateLimits.rateLimits
    ) {
      if (!ready) {
        return;
      }
      void loadAccountRateLimits();
    }
    if (activeDomain === "skills" && settings.skills.lastLoadedAt === null && !settings.skills.loading && !settings.skills.error) {
      if (!ready) {
        return;
      }
      void loadSkills();
    }
  }, [
    activeDomain,
    loadAppearance,
    loadAccount,
    loadAccountRateLimits,
    loadMcpServers,
    loadModelsByok,
    loadSettingsConfig,
    loadSkills,
    ready,
    settings.appearance.lastLoadedAt,
    settings.appearance.loading,
    settings.account.lastLoadedAt,
    settings.account.loading,
    settings.accountRateLimits.loading,
    settings.accountRateLimits.rateLimits,
    settings.config,
    settings.error,
    settings.loading,
    settings.mcp.error,
    settings.mcp.lastLoadedAt,
    settings.mcp.loading,
    settings.modelsByok.loading,
    settings.modelsByok.supportedProviders.length,
    settings.skills.error,
    settings.skills.lastLoadedAt,
    settings.skills.loading,
  ]);

  const currentCwd = settings.skills.scanTargets[0]?.cwd ?? null;

  return (
    <div className="settings-layout">
      <SettingsNav active={activeDomain} onDomainChange={onDomainChange} />

      <section className="settings-surface">
        <main className="settings-main">
          {activeDomain === "appearance" ? (
            <AppearanceSettings settings={settings} controller={controller} />
          ) : activeDomain === "skills" ? (
            <SkillsSettingsHeader
              onForceRescan={() => void controller.loadSkills({ forceReload: true })}
              forceRescanDisabled={!ready || settings.skills.loading}
              onReload={() => void controller.loadSkills()}
              reloadDisabled={!ready || settings.skills.loading}
            />
          ) : (
            <SettingsHeaderDefault
              title={title}
              note={note}
              reloadDisabled={
                !ready ||
                settings.loading ||
                settings.mcp.reloading ||
                settings.modelsByok.loading ||
                settings.skills.loading ||
                settings.account.loading
              }
              onReload={() => {
                if (activeDomain === "mcp") {
                  void controller.reloadMcpServers();
                  return;
                }
                if (activeDomain === "models") {
                  void controller.loadModelsByok();
                  void controller.loadAccount();
                  void controller.loadAccountRateLimits();
                  return;
                }
                if (activeDomain === "account") {
                  void controller.loadAccount();
                  void controller.loadAccountRateLimits();
                  return;
                }
                void controller.loadSettingsConfig();
              }}
            />
          )}

          {settings.deprecationNotices.length > 0 || settings.configWarnings.length > 0 ? (
            <div className="settings-notices">
              {settings.deprecationNotices.slice(-2).map((notice) => (
                <DeprecationNoticeCard
                  key={`dep-${notice.summary}`}
                  summary={notice.summary}
                  details={notice.details ?? ""}
                  onDismiss={() => controller.dismissDeprecationNotice(notice.summary)}
                />
              ))}
              {settings.configWarnings.slice(-2).map((warning) => (
                <ConfigWarningCard
                  key={`warn-${warning.summary}`}
                  summary={warning.summary}
                  path={warning.path ?? "--"}
                  range={
                    warning.range
                      ? `${warning.range.start.line}:${warning.range.start.column} - ${warning.range.end.line}:${warning.range.end.column}`
                      : "--"
                  }
                  onDismiss={() => controller.dismissConfigWarning(warning.summary)}
                />
              ))}
            </div>
          ) : null}

          {activeDomain === "mcp" ? (
            <McpSettingsBody settings={settings} controller={controller} onStartMcpChat={onStartMcpChat} />
          ) : null}
          {activeDomain === "models" ? <ModelsSettingsBody settings={settings} controller={controller} /> : null}
          {activeDomain === "skills" ? (
            <SkillsSettingsBody settings={settings} controller={controller} currentCwd={currentCwd} />
          ) : null}
          {activeDomain === "general" ? (
            <SettingsGeneral
              settings={settings}
              controller={controller}
              onDeveloperInstructionsChange={onDeveloperInstructionsChange}
            />
          ) : null}
          {activeDomain === "account" ? (
            <AccountSettingsBody settings={settings} controller={controller} />
          ) : null}

          <div className="generic-actions">
            <button type="button" className="secondary-btn" onClick={onBackToSession}>
              Back to session
            </button>
          </div>
        </main>
      </section>
    </div>
  );
}



