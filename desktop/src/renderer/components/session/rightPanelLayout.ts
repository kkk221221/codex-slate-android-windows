interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const SESSION_RIGHT_PANEL_STORAGE_KEY = "codex-full:session-right-panel-layout";

export const SESSION_RIGHT_PANEL_DEFAULT_WIDTH = 520;
export const SESSION_RIGHT_PANEL_MIN_WIDTH = 360;
export const SESSION_RIGHT_PANEL_MAX_WIDTH = 960;
export const SESSION_RIGHT_PANEL_CONTENT_MIN_WIDTH = 420;

function normalizeStoredWidth(width: number): number {
  if (!Number.isFinite(width)) {
    return SESSION_RIGHT_PANEL_DEFAULT_WIDTH;
  }
  return Math.min(SESSION_RIGHT_PANEL_MAX_WIDTH, Math.max(SESSION_RIGHT_PANEL_MIN_WIDTH, Math.round(width)));
}

export function getMaxSessionRightPanelWidth(layoutWidth: number): number {
  if (!Number.isFinite(layoutWidth) || layoutWidth <= 0) {
    return SESSION_RIGHT_PANEL_MAX_WIDTH;
  }
  return Math.max(
    SESSION_RIGHT_PANEL_MIN_WIDTH,
    Math.min(SESSION_RIGHT_PANEL_MAX_WIDTH, Math.floor(layoutWidth - SESSION_RIGHT_PANEL_CONTENT_MIN_WIDTH)),
  );
}

export function clampSessionRightPanelWidth(rawWidth: number, layoutWidth: number): number {
  const nextWidth = Number.isFinite(rawWidth) ? rawWidth : SESSION_RIGHT_PANEL_DEFAULT_WIDTH;
  const maxWidth = getMaxSessionRightPanelWidth(layoutWidth);
  return Math.min(maxWidth, Math.max(SESSION_RIGHT_PANEL_MIN_WIDTH, Math.round(nextWidth)));
}

export function readSessionRightPanelWidth(storage?: StorageLike | null): number {
  if (!storage) {
    return SESSION_RIGHT_PANEL_DEFAULT_WIDTH;
  }

  try {
    const rawValue = storage.getItem(SESSION_RIGHT_PANEL_STORAGE_KEY);
    if (!rawValue) {
      return SESSION_RIGHT_PANEL_DEFAULT_WIDTH;
    }
    const parsed = JSON.parse(rawValue) as { width?: number } | null;
    return normalizeStoredWidth(typeof parsed?.width === "number" ? parsed.width : SESSION_RIGHT_PANEL_DEFAULT_WIDTH);
  } catch {
    return SESSION_RIGHT_PANEL_DEFAULT_WIDTH;
  }
}

export function persistSessionRightPanelWidth(width: number, storage?: StorageLike | null): void {
  if (!storage) {
    return;
  }

  try {
    storage.setItem(
      SESSION_RIGHT_PANEL_STORAGE_KEY,
      JSON.stringify({
        width: normalizeStoredWidth(width),
      }),
    );
  } catch {}
}
