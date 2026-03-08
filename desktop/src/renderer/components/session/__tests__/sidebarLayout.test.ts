import { describe, expect, it } from "vitest";
import {
  clampSessionSidebarWidth,
  getMaxSessionSidebarWidth,
  persistSessionSidebarLayout,
  readSessionSidebarLayout,
  SESSION_SIDEBAR_DEFAULT_WIDTH,
  SESSION_SIDEBAR_MAX_WIDTH,
  SESSION_SIDEBAR_MIN_WIDTH,
} from "../sidebarLayout";

function createStorage(initialValue?: string) {
  const store = new Map<string, string>();
  if (initialValue !== undefined) {
    store.set("codex-full:session-sidebar-layout", initialValue);
  }
  return {
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

describe("sidebarLayout", () => {
  it("returns the default layout prefs when storage is empty", () => {
    expect(readSessionSidebarLayout(createStorage())).toEqual({
      collapsed: false,
      width: SESSION_SIDEBAR_DEFAULT_WIDTH,
    });
  });

  it("normalizes malformed persisted width values", () => {
    expect(readSessionSidebarLayout(createStorage(JSON.stringify({ collapsed: true, width: 0 })))).toEqual({
      collapsed: true,
      width: SESSION_SIDEBAR_MIN_WIDTH,
    });

    expect(
      readSessionSidebarLayout(createStorage(JSON.stringify({ collapsed: false, width: 9999 }))),
    ).toEqual({
      collapsed: false,
      width: SESSION_SIDEBAR_MAX_WIDTH,
    });
  });

  it("clamps the expanded width against layout width and min content width", () => {
    expect(getMaxSessionSidebarWidth(1600)).toBe(520);
    expect(getMaxSessionSidebarWidth(1024)).toBe(384);
    expect(clampSessionSidebarWidth(900, 1024)).toBe(384);
    expect(clampSessionSidebarWidth(120, 1600)).toBe(SESSION_SIDEBAR_MIN_WIDTH);
  });

  it("persists normalized prefs back to storage", () => {
    const storage = createStorage();

    persistSessionSidebarLayout({ collapsed: true, width: 9999 }, storage);

    expect(readSessionSidebarLayout(storage)).toEqual({
      collapsed: true,
      width: SESSION_SIDEBAR_MAX_WIDTH,
    });
  });
});
