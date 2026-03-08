export interface SessionSidebarLayoutPrefs {
  collapsed: boolean;
  width: number;
}

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const SESSION_SIDEBAR_STORAGE_KEY = "codex-full:session-sidebar-layout";

export const SESSION_SIDEBAR_COLLAPSED_WIDTH = 76;
export const SESSION_SIDEBAR_DEFAULT_WIDTH = 320;
export const SESSION_SIDEBAR_MIN_WIDTH = 248;
export const SESSION_SIDEBAR_MAX_WIDTH = 520;
export const SESSION_CONTENT_MIN_WIDTH = 640;
export const SESSION_SIDEBAR_EXPAND_THRESHOLD = 132;

function normalizeStoredWidth(width: number): number {
  if (!Number.isFinite(width)) {
    return SESSION_SIDEBAR_DEFAULT_WIDTH;
  }
  return Math.min(SESSION_SIDEBAR_MAX_WIDTH, Math.max(SESSION_SIDEBAR_MIN_WIDTH, Math.round(width)));
}

export function getMaxSessionSidebarWidth(layoutWidth: number): number {
  if (!Number.isFinite(layoutWidth) || layoutWidth <= 0) {
    return SESSION_SIDEBAR_MAX_WIDTH;
  }
  return Math.max(
    SESSION_SIDEBAR_MIN_WIDTH,
    Math.min(SESSION_SIDEBAR_MAX_WIDTH, Math.floor(layoutWidth - SESSION_CONTENT_MIN_WIDTH)),
  );
}

export function clampSessionSidebarWidth(rawWidth: number, layoutWidth: number): number {
  const nextWidth = Number.isFinite(rawWidth) ? rawWidth : SESSION_SIDEBAR_DEFAULT_WIDTH;
  const maxWidth = getMaxSessionSidebarWidth(layoutWidth);
  return Math.min(maxWidth, Math.max(SESSION_SIDEBAR_MIN_WIDTH, Math.round(nextWidth)));
}

export function readSessionSidebarLayout(storage?: StorageLike | null): SessionSidebarLayoutPrefs {
  if (!storage) {
    return { collapsed: false, width: SESSION_SIDEBAR_DEFAULT_WIDTH };
  }

  try {
    const rawValue = storage.getItem(SESSION_SIDEBAR_STORAGE_KEY);
    if (!rawValue) {
      return { collapsed: false, width: SESSION_SIDEBAR_DEFAULT_WIDTH };
    }

    const parsed = JSON.parse(rawValue) as Partial<SessionSidebarLayoutPrefs> | null;
    if (!parsed || typeof parsed !== "object") {
      return { collapsed: false, width: SESSION_SIDEBAR_DEFAULT_WIDTH };
    }

    return {
      collapsed: parsed.collapsed === true,
      width: normalizeStoredWidth(typeof parsed.width === "number" ? parsed.width : SESSION_SIDEBAR_DEFAULT_WIDTH),
    };
  } catch {
    return { collapsed: false, width: SESSION_SIDEBAR_DEFAULT_WIDTH };
  }
}

export function persistSessionSidebarLayout(
  prefs: SessionSidebarLayoutPrefs,
  storage?: StorageLike | null,
): void {
  if (!storage) {
    return;
  }

  try {
    storage.setItem(
      SESSION_SIDEBAR_STORAGE_KEY,
      JSON.stringify({
        collapsed: prefs.collapsed,
        width: normalizeStoredWidth(prefs.width),
      }),
    );
  } catch {}
}
