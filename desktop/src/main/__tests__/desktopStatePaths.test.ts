// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  APP_SERVER_CODEX_HOME_DEFAULT_DIRNAME,
  DESKTOP_STATE_HOME_DEFAULT_DIRNAME,
  resolveAppServerCodexHome,
  resolveDesktopStateHome,
} from "../desktopStatePaths";

describe("desktopStatePaths", () => {
  it("keeps app-server codex home on the shared CODEX_HOME path", () => {
    expect(
      resolveAppServerCodexHome({
        env: {},
        homedirPath: "C:\\Users\\kkk",
      }),
    ).toBe(`C:\\Users\\kkk\\${APP_SERVER_CODEX_HOME_DEFAULT_DIRNAME}`);
  });

  it("uses a dedicated desktop state home by default", () => {
    expect(
      resolveDesktopStateHome({
        env: {},
        homedirPath: "C:\\Users\\kkk",
      }),
    ).toBe(`C:\\Users\\kkk\\${DESKTOP_STATE_HOME_DEFAULT_DIRNAME}`);
  });

  it("allows overriding the desktop state home separately", () => {
    expect(
      resolveDesktopStateHome({
        env: {
          CODEX_HOME: "D:\\shared-codex",
          CODEX_DESKTOP_HOME: "E:\\desktop-state",
        },
        homedirPath: "C:\\Users\\kkk",
      }),
    ).toBe("E:\\desktop-state");
  });
});
