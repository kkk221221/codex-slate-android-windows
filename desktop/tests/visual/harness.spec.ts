import { describe, expect, it } from "vitest";
import { defaultSnapshotStateForRow } from "../../scripts/visual/realDesktopHarness.mjs";

describe("realDesktopHarness page/state mapping", () => {
  it("maps settings-remote-connections to settings route metadata", () => {
    const state = defaultSnapshotStateForRow({
      host: "browser",
      theme: "light",
      page: "settings-remote-connections",
      state: "default",
    });

    expect(state.host).toBe("browser");
    expect(state.tab).toBe("settings");
    expect(state.domainLabel).toBe("Remote Connections");
    expect(state.page).toBe("settings-remote-connections");
  });

  it("fails closed for unknown page mapping", () => {
    expect(() =>
      defaultSnapshotStateForRow({
        host: "electron",
        theme: "dark",
        page: "settings-unknown-zone",
        state: "default",
      }),
    ).toThrow(/Unsupported snapshot matrix page/i);
  });

  it("fails closed for unsupported host/state values", () => {
    expect(() =>
      defaultSnapshotStateForRow({
        host: "web",
        theme: "dark",
        page: "session-main",
        state: "default",
      }),
    ).toThrow(/Unsupported snapshot matrix host/i);

    expect(() =>
      defaultSnapshotStateForRow({
        host: "electron",
        theme: "dark",
        page: "session-main",
        state: "pressed",
      }),
    ).toThrow(/Unsupported snapshot matrix state/i);
  });
});
