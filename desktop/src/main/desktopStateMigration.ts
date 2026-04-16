type JsonPrimitive = string | number | boolean | null;
interface JsonObject {
  [key: string]: JsonValue;
}
interface JsonArray extends Array<JsonValue> {}
type JsonValue = JsonPrimitive | JsonObject | JsonArray;

export const DESKTOP_GLOBAL_STATE_KEYS = [
  "workspace-projects",
  "selected-workspace-project-id",
  "thread-workspace-project-ids",
  "hidden-workspace-project-roots",
  "electron-saved-workspace-roots",
  "active-workspace-roots",
  "electron-workspace-root-labels",
  "appearance",
  "local-environment-active-file",
  "worktree-keep-count",
  "thread-worktree-owners",
] as const;

function cloneJsonValue(value: JsonValue): JsonValue {
  if (Array.isArray(value)) {
    return value.map((entry) => cloneJsonValue(entry as JsonValue));
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [key, cloneJsonValue(entry as JsonValue)]),
    );
  }
  return value;
}

export function extractDesktopGlobalState(source: Record<string, unknown>): JsonObject {
  const extracted: JsonObject = {};
  for (const key of DESKTOP_GLOBAL_STATE_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(source, key)) {
      continue;
    }
    const value = source[key];
    if (typeof value === "undefined") {
      continue;
    }
    extracted[key] = cloneJsonValue(value as JsonValue);
  }
  return extracted;
}
