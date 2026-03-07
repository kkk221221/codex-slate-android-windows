import type { AppServerNotification } from "../../../shared/appserver";
import type { SessionState } from "../appTypes";

const KNOWN_NOTIFICATION_METHODS = new Set<AppServerNotification["method"]>([
  "error",
  "thread/started",
  "thread/status/changed",
  "thread/archived",
  "thread/unarchived",
  "thread/closed",
  "thread/name/updated",
  "thread/tokenUsage/updated",
  "turn/started",
  "turn/completed",
  "turn/diff/updated",
  "turn/plan/updated",
  "item/started",
  "item/completed",
  "rawResponseItem/completed",
  "item/agentMessage/delta",
  "item/plan/delta",
  "item/commandExecution/outputDelta",
  "item/commandExecution/terminalInteraction",
  "item/fileChange/outputDelta",
  "serverRequest/resolved",
  "item/mcpToolCall/progress",
  "mcpServer/oauthLogin/completed",
  "account/updated",
  "account/rateLimits/updated",
  "app/list/updated",
  "item/reasoning/summaryTextDelta",
  "item/reasoning/summaryPartAdded",
  "item/reasoning/textDelta",
  "thread/compacted",
  "model/rerouted",
  "deprecationNotice",
  "configWarning",
  "fuzzyFileSearch/sessionUpdated",
  "fuzzyFileSearch/sessionCompleted",
  "thread/realtime/started",
  "thread/realtime/itemAdded",
  "thread/realtime/outputAudio/delta",
  "thread/realtime/error",
  "thread/realtime/closed",
  "windows/worldWritableWarning",
  "windowsSandbox/setupCompleted",
  "account/login/completed",
  "authStatusChange",
  "loginChatGptComplete",
  "sessionConfigured",
]);

const TURN_SCOPED_METHODS = new Set<AppServerNotification["method"]>([
  "turn/completed",
  "turn/diff/updated",
  "turn/plan/updated",
  "item/started",
  "item/completed",
  "item/agentMessage/delta",
  "item/reasoning/summaryTextDelta",
  "item/reasoning/textDelta",
  "item/plan/delta",
  "item/commandExecution/outputDelta",
  "item/commandExecution/terminalInteraction",
  "item/fileChange/outputDelta",
  "item/mcpToolCall/progress",
]);

export interface IngressVersionPolicy {
  expectedVersion?: string;
  allowMissingVersion?: boolean;
}

export interface IngressValidationContext {
  session: Pick<SessionState, "threadId" | "activeTurnId" | "threadViewsById">;
  versionPolicy?: IngressVersionPolicy;
}

type IngressRejectReason = "schema" | "version" | "orphan";

type IngressRejected = {
  accepted: false;
  reason: IngressRejectReason;
  detail: string;
};

type IngressAccepted = {
  accepted: true;
  notification: AppServerNotification;
};

export type ValidatedIngressResult = IngressAccepted | IngressRejected;

interface ParsedNotificationEnvelope {
  method: AppServerNotification["method"];
  params: Record<string, unknown>;
  notification: AppServerNotification;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function safeStringify(value: unknown): string {
  try {
    return JSON.stringify(value);
  } catch (_error) {
    return String(value);
  }
}

function asString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function reject(reason: IngressRejectReason, detail: string): IngressRejected {
  return {
    accepted: false,
    reason,
    detail,
  };
}

function parseEnvelope(rawNotification: unknown): ParsedNotificationEnvelope | IngressRejected {
  if (!isRecord(rawNotification)) {
    return reject("schema", `Notification must be an object. payload=${safeStringify(rawNotification)}`);
  }

  const method = asString(rawNotification.method);
  if (!method) {
    return reject(
      "schema",
      `Notification method must be a string. payload=${safeStringify(rawNotification)}`,
    );
  }

  if (!KNOWN_NOTIFICATION_METHODS.has(method as AppServerNotification["method"])) {
    return reject("schema", `Unknown notification method: ${method}`);
  }

  if (!isRecord(rawNotification.params)) {
    return reject("schema", `Notification params must be an object. method=${method}`);
  }

  return {
    method: method as AppServerNotification["method"],
    params: rawNotification.params,
    notification: rawNotification as AppServerNotification,
  };
}

function validateVersion(
  rawNotification: unknown,
  method: AppServerNotification["method"],
  versionPolicy?: IngressVersionPolicy,
): IngressRejected | null {
  if (!isRecord(rawNotification)) {
    return reject("schema", "Notification envelope is not an object while validating version");
  }

  const expectedVersion = versionPolicy?.expectedVersion;
  const allowMissingVersion = versionPolicy?.allowMissingVersion ?? true;
  const incomingVersion = rawNotification.version;

  if (typeof incomingVersion === "undefined") {
    if (allowMissingVersion) {
      return null;
    }
    return reject("version", `Missing version field. method=${method}`);
  }

  if (typeof incomingVersion !== "string") {
    return reject("version", `Notification version must be a string. method=${method}`);
  }

  if (expectedVersion && incomingVersion !== expectedVersion) {
    return reject(
      "version",
      `Version mismatch. expected=${expectedVersion}; actual=${incomingVersion}; method=${method}`,
    );
  }

  return null;
}

function extractTurnScopeIdentifiers(
  method: AppServerNotification["method"],
  params: Record<string, unknown>,
): { threadId: string; turnId: string } | IngressRejected {
  const threadId = asString(params.threadId);
  if (!threadId) {
    return reject("schema", `Missing threadId for turn-scoped method=${method}`);
  }

  if (method === "turn/completed") {
    const turn = isRecord(params.turn) ? params.turn : null;
    const turnId = turn ? asString(turn.id) : null;
    if (!turnId) {
      return reject("schema", `Missing turn.id for method=${method}`);
    }
    return { threadId, turnId };
  }

  const turnId = asString(params.turnId);
  if (!turnId) {
    return reject("schema", `Missing turnId for turn-scoped method=${method}`);
  }
  return { threadId, turnId };
}

function validateOrphan(
  method: AppServerNotification["method"],
  params: Record<string, unknown>,
  session: Pick<SessionState, "threadId" | "activeTurnId" | "threadViewsById">,
): IngressRejected | null {
  if (!TURN_SCOPED_METHODS.has(method)) {
    return null;
  }

  const identifiers = extractTurnScopeIdentifiers(method, params);
  if ("accepted" in identifiers) {
    return identifiers;
  }

  const { threadId, turnId } = identifiers;

  const trackedTurnId =
    session.threadId === threadId
      ? session.activeTurnId
      : session.threadViewsById[threadId]?.activeTurnId ?? null;

  if (!trackedTurnId) {
    return reject(
      "orphan",
      `No tracked turn for incoming ${method}. incomingThread=${threadId}; incomingTurn=${turnId}`,
    );
  }

  if (trackedTurnId !== turnId) {
    return reject(
      "orphan",
      `Turn mismatch for ${method}. tracked=${trackedTurnId}; incoming=${turnId}; thread=${threadId}`,
    );
  }

  return null;
}

export function validateNotificationIngress(
  rawNotification: unknown,
  context: IngressValidationContext,
): ValidatedIngressResult {
  const parsed = parseEnvelope(rawNotification);
  if ("accepted" in parsed) {
    return parsed;
  }

  const versionError = validateVersion(rawNotification, parsed.method, context.versionPolicy);
  if (versionError) {
    return versionError;
  }

  const orphanError = validateOrphan(parsed.method, parsed.params, context.session);
  if (orphanError) {
    return orphanError;
  }

  return {
    accepted: true,
    notification: parsed.notification,
  };
}

