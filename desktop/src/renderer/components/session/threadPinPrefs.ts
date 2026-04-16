export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const PINNED_THREAD_IDS_STORAGE_KEY = "codex-full:pinned-thread-ids";

export function readPinnedThreadIds(storage?: StorageLike | null): Record<string, boolean> {
  if (!storage) {
    return {};
  }

  try {
    const rawValue = storage.getItem(PINNED_THREAD_IDS_STORAGE_KEY);
    if (!rawValue) {
      return {};
    }

    const parsed = JSON.parse(rawValue) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }

    return Object.fromEntries(
      Object.entries(parsed).filter(
        (entry): entry is [string, boolean] => typeof entry[0] === "string" && entry[0].length > 0 && entry[1] === true,
      ),
    );
  } catch {
    return {};
  }
}

export function persistPinnedThreadIds(
  pinnedThreadIds: Record<string, boolean>,
  storage?: StorageLike | null,
): void {
  if (!storage) {
    return;
  }

  try {
    storage.setItem(
      PINNED_THREAD_IDS_STORAGE_KEY,
      JSON.stringify(
        Object.fromEntries(
          Object.entries(pinnedThreadIds).filter(
            (entry): entry is [string, boolean] => typeof entry[0] === "string" && entry[0].length > 0 && entry[1] === true,
          ),
        ),
      ),
    );
  } catch {}
}
