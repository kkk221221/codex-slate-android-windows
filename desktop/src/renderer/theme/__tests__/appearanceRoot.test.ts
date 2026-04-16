import "@testing-library/jest-dom/vitest";
import { describe, expect, it, vi } from "vitest";
import {
  createDefaultAppearanceSettings,
  type AppearanceSettings,
} from "../../../shared/appearance";
import {
  applyAppearanceToRoot,
  bootstrapAppearanceToRoot,
  getSystemAppearanceMode,
} from "../appearanceRoot";

describe("appearanceRoot", () => {
  it("applies appearance attributes and css variables to the document element", () => {
    const root = document.documentElement;
    const settings: AppearanceSettings = {
      ...createDefaultAppearanceSettings(),
      mode: "dark",
      contrast: 70,
      translucentSidebar: false,
    };

    const resolved = applyAppearanceToRoot(root, settings, "light");

    expect(resolved).toBe("dark");
    expect(root.dataset.theme).toBe("dark");
    expect(root.dataset.themeMode).toBe("dark");
    expect(root.dataset.sidebarStyle).toBe("solid");
    expect(root.style.getPropertyValue("--theme-accent")).toBe(settings.darkPalette.accentColor);
    expect(root.style.getPropertyValue("--app-base-bg")).toBeTruthy();
  });

  it("bootstraps from desktop api when available", async () => {
    const root = document.documentElement;
    const settings: AppearanceSettings = {
      ...createDefaultAppearanceSettings(),
      mode: "light",
      lightPalette: {
        accentColor: "#8a6c52",
        backgroundColor: "#f6f0e8",
        foregroundColor: "#261f19",
      },
    };
    const readAppearanceSettings = vi.fn(async () => settings);

    const loaded = await bootstrapAppearanceToRoot(root, { readAppearanceSettings });

    expect(readAppearanceSettings).toHaveBeenCalledTimes(1);
    expect(loaded.lightPalette.accentColor).toBe("#8a6c52");
    expect(root.dataset.themeMode).toBe("light");
    expect(root.style.getPropertyValue("--theme-accent")).toBe("#8a6c52");
  });

  it("falls back to the system preference helper", () => {
    expect(getSystemAppearanceMode(null)).toBe("light");
  });
});
