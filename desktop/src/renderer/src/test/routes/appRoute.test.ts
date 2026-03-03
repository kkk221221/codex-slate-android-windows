import { describe, expect, it } from "vitest";
import { resolveAppRoute } from "../../ui/routes/appRoute";

describe("resolveAppRoute", () => {
  it("resolves settings route with default domain", () => {
    const route = resolveAppRoute("settings");
    expect(route.page).toBe("settings");
    expect(route.settingsDomain).toBe("general");
  });

  it("resolves explicit known settings domain", () => {
    const route = resolveAppRoute("settings", "mcp");
    expect(route.settingsDomain).toBe("mcp");
  });

  it("guards disabled settings route and falls back to general", () => {
    const route = resolveAppRoute("settings", "usage", {
      availableSettingsDomains: ["general", "agent", "mcp"],
    });
    expect(route.settingsDomain).toBe("general");
  });

  it("resolves session route without settings domain", () => {
    const route = resolveAppRoute("session", "usage");
    expect(route.page).toBe("session");
    expect(route.settingsDomain).toBeNull();
  });
});
