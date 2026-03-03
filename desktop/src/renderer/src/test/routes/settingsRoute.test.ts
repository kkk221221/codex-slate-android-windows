import { describe, expect, it } from "vitest";
import {
  DEFAULT_SETTINGS_DOMAIN,
  resolveSettingsDomainRoute,
} from "../../ui/routes/settingsRoute";

describe("resolveSettingsDomainRoute", () => {
  it("returns general when domain is missing", () => {
    expect(resolveSettingsDomainRoute(undefined)).toBe(DEFAULT_SETTINGS_DOMAIN);
    expect(resolveSettingsDomainRoute(null)).toBe(DEFAULT_SETTINGS_DOMAIN);
    expect(resolveSettingsDomainRoute("")).toBe(DEFAULT_SETTINGS_DOMAIN);
  });

  it("returns general when domain is invalid", () => {
    expect(resolveSettingsDomainRoute("unknown-domain")).toBe(DEFAULT_SETTINGS_DOMAIN);
  });

  it("keeps known settings domain", () => {
    expect(resolveSettingsDomainRoute("general")).toBe("general");
    expect(resolveSettingsDomainRoute("usage")).toBe("usage");
  });

  it("falls back when requested domain is disabled by feature gate", () => {
    expect(
      resolveSettingsDomainRoute("usage", {
        availableDomains: ["general", "agent", "mcp"],
      }),
    ).toBe("general");
  });

  it("uses first available domain when general is unavailable", () => {
    expect(
      resolveSettingsDomainRoute("usage", {
        availableDomains: ["agent", "mcp"],
      }),
    ).toBe("agent");
  });
});
