import { describe, expect, it } from "vitest";
import {
  clampSessionRightPanelWidth,
  getMaxSessionRightPanelWidth,
  persistSessionRightPanelWidth,
  readSessionRightPanelWidth,
  SESSION_RIGHT_PANEL_DEFAULT_WIDTH,
  SESSION_RIGHT_PANEL_MAX_WIDTH,
  SESSION_RIGHT_PANEL_MIN_WIDTH,
} from "../rightPanelLayout";

function createStorage(initialValue?: string) {
  const store = new Map<string, string>();
  if (initialValue !== undefined) {
    store.set("codex-full:session-right-panel-layout", initialValue);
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

describe("rightPanelLayout", () => {
  it("returns the default width when storage is empty", () => {
    expect(readSessionRightPanelWidth(createStorage())).toBe(SESSION_RIGHT_PANEL_DEFAULT_WIDTH);
  });

  it("normalizes malformed persisted widths", () => {
    expect(readSessionRightPanelWidth(createStorage(JSON.stringify({ width: 0 })))).toBe(
      SESSION_RIGHT_PANEL_MIN_WIDTH,
    );
    expect(readSessionRightPanelWidth(createStorage(JSON.stringify({ width: 9999 })))).toBe(
      SESSION_RIGHT_PANEL_MAX_WIDTH,
    );
  });

  it("clamps the width against the available layout width", () => {
    expect(getMaxSessionRightPanelWidth(1800)).toBe(960);
    expect(getMaxSessionRightPanelWidth(1024)).toBe(604);
    expect(clampSessionRightPanelWidth(900, 1024)).toBe(604);
    expect(clampSessionRightPanelWidth(120, 1800)).toBe(SESSION_RIGHT_PANEL_MIN_WIDTH);
  });

  it("persists a normalized width", () => {
    const storage = createStorage();

    persistSessionRightPanelWidth(9999, storage);

    expect(readSessionRightPanelWidth(storage)).toBe(SESSION_RIGHT_PANEL_MAX_WIDTH);
  });
});
