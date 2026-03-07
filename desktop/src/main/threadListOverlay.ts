import type { Thread } from "../protocol/v2/Thread";
import type { ThreadListResponse } from "../protocol/v2/ThreadListResponse";

export interface ObservedThreadRecord {
  thread: Thread;
  archived: boolean;
  observedAt: number;
}

export type ObservedThreadMap = Record<string, ObservedThreadRecord>;

interface MergeOptions {
  archived: boolean;
  now?: number;
  ttlMs?: number;
}

function sortThreadsByUpdatedAt(threads: Thread[]): Thread[] {
  return [...threads].sort((left, right) => {
    if (right.updatedAt !== left.updatedAt) {
      return right.updatedAt - left.updatedAt;
    }
    if (right.createdAt !== left.createdAt) {
      return right.createdAt - left.createdAt;
    }
    return left.id.localeCompare(right.id);
  });
}

export function rememberObservedThread(
  observedThreadsById: ObservedThreadMap,
  thread: Thread,
  archived: boolean,
  observedAt = Date.now(),
): ObservedThreadMap {
  return {
    ...observedThreadsById,
    [thread.id]: {
      thread,
      archived,
      observedAt,
    },
  };
}

export function forgetObservedThread(
  observedThreadsById: ObservedThreadMap,
  threadId: string,
): ObservedThreadMap {
  if (!observedThreadsById[threadId]) {
    return observedThreadsById;
  }
  const nextObservedThreadsById = { ...observedThreadsById };
  delete nextObservedThreadsById[threadId];
  return nextObservedThreadsById;
}

export function mergeObservedThreadsIntoList(
  observedThreadsById: ObservedThreadMap,
  response: ThreadListResponse,
  { archived, now = Date.now(), ttlMs = 30_000 }: MergeOptions,
): { observedThreadsById: ObservedThreadMap; response: ThreadListResponse } {
  const responseIds = new Set(response.data.map((thread) => thread.id));
  const nextObservedThreadsById: ObservedThreadMap = {};
  const overlayThreads: Thread[] = [];

  for (const [threadId, record] of Object.entries(observedThreadsById)) {
    if (now - record.observedAt > ttlMs) {
      continue;
    }
    if (responseIds.has(threadId)) {
      continue;
    }
    nextObservedThreadsById[threadId] = record;
    if (record.archived === archived) {
      overlayThreads.push(record.thread);
    }
  }

  if (overlayThreads.length === 0) {
    return {
      observedThreadsById: nextObservedThreadsById,
      response,
    };
  }

  return {
    observedThreadsById: nextObservedThreadsById,
    response: {
      ...response,
      data: sortThreadsByUpdatedAt([...response.data, ...overlayThreads]),
    },
  };
}
