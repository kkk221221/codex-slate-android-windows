import { describe, expect, it } from "vitest";
import {
  createThemeState,
  setCodeTheme,
  setUiTheme,
} from "../../ui/theme/themeState";

describe("themeState", () => {
  it("initializes with independent defaults", () => {
    const state = createThemeState();
    expect(state.uiTheme).toBe("nebula");
    expect(state.codeTheme).toBe("codex-dark");
  });

  it("updates UI theme without mutating code theme", () => {
    const state = createThemeState({ uiTheme: "terminal", codeTheme: "solarized" });
    const next = setUiTheme(state, "daylight");

    expect(next.uiTheme).toBe("daylight");
    expect(next.codeTheme).toBe("solarized");
  });

  it("updates code theme without mutating UI theme", () => {
    const state = createThemeState({ uiTheme: "terminal", codeTheme: "solarized" });
    const next = setCodeTheme(state, "high-contrast");

    expect(next.uiTheme).toBe("terminal");
    expect(next.codeTheme).toBe("high-contrast");
  });

  it("falls back to defaults for unknown theme values", () => {
    const state = createThemeState({ uiTheme: "unknown-ui", codeTheme: "unknown-code" });

    expect(state.uiTheme).toBe("nebula");
    expect(state.codeTheme).toBe("codex-dark");
  });
});
