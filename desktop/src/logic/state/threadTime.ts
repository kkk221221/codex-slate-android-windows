import type { Thread } from "../../protocol/v2/Thread";
import type { ThreadListEntry } from "./appTypes";

const UNIX_MS_THRESHOLD = 1_000_000_000_000;

export function normalizeProtocolTimestamp(timestamp: number): number {
  return timestamp < UNIX_MS_THRESHOLD ? timestamp * 1000 : timestamp;
}

export function toThreadListEntryFromProtocol(
  thread: Thread,
  archived = false,
): ThreadListEntry {
  return {
    id: thread.id,
    preview: thread.preview,
    name: thread.name,
    modelProvider: thread.modelProvider,
    cwd: thread.cwd,
    createdAt: normalizeProtocolTimestamp(thread.createdAt),
    updatedAt: normalizeProtocolTimestamp(thread.updatedAt),
    status: thread.status,
    archived,
    ephemeral: thread.ephemeral,
  };
}
