export type AppearanceMode = "light" | "dark" | "system";
export type ResolvedAppearanceMode = "light" | "dark";

export interface AppearancePalette {
  accentColor: string;
  backgroundColor: string;
  foregroundColor: string;
}

export interface AppearanceSettings {
  mode: AppearanceMode;
  lightPalette: AppearancePalette;
  darkPalette: AppearancePalette;
  uiFontFamily: string;
  codeFontFamily: string;
  uiFontSize: number;
  codeFontSize: number;
  contrast: number;
  translucentSidebar: boolean;
}

export interface AppearanceSettingsWriteParams {
  settings: AppearanceSettings;
}

export interface AppearanceThemeTokens {
  mode: ResolvedAppearanceMode;
  accent: string;
  accentSoft: string;
  accentText: string;
  appBackground: string;
  appBackgroundOverlay: string;
  sidebarBackground: string;
  sidebarSolidBackground: string;
  sidebarHighlight: string;
  surface: string;
  surfaceElevated: string;
  surfaceSubtle: string;
  surfaceHover: string;
  overlay: string;
  foreground: string;
  foregroundMuted: string;
  foregroundSoft: string;
  border: string;
  borderStrong: string;
  divider: string;
  focusRing: string;
  danger: string;
  warn: string;
  success: string;
  info: string;
  shadowSm: string;
  shadowMd: string;
  shadowLg: string;
  shadowInset: string;
  uiFontFamily: string;
  codeFontFamily: string;
  uiFontSize: string;
  codeFontSize: string;
  contentSurfaceRadius: string;
  radiusSm: string;
  radiusMd: string;
  radiusLg: string;
  radiusXl: string;
}

export const APPEARANCE_GLOBAL_STATE_KEY = "appearance" as const;

const DEFAULT_LIGHT_PALETTE: AppearancePalette = {
  accentColor: "#c07a5d",
  backgroundColor: "#f4f1eb",
  foregroundColor: "#27211b",
};

const DEFAULT_DARK_PALETTE: AppearancePalette = {
  accentColor: "#7cb1a4",
  backgroundColor: "#171613",
  foregroundColor: "#f3eee6",
};

const DEFAULT_UI_FONT_FAMILY =
  '"Segoe UI Variable Text", "Inter", "SF Pro Text", "Helvetica Neue", system-ui, sans-serif';
const DEFAULT_CODE_FONT_FAMILY =
  '"Cascadia Code", "Iosevka Fixed", "SFMono-Regular", Consolas, "Liberation Mono", monospace';

export const DEFAULT_APPEARANCE_SETTINGS: AppearanceSettings = {
  mode: "system",
  lightPalette: DEFAULT_LIGHT_PALETTE,
  darkPalette: DEFAULT_DARK_PALETTE,
  uiFontFamily: DEFAULT_UI_FONT_FAMILY,
  codeFontFamily: DEFAULT_CODE_FONT_FAMILY,
  uiFontSize: 15,
  codeFontSize: 13,
  contrast: 48,
  translucentSidebar: true,
};

export function createDefaultAppearancePalette(
  mode: ResolvedAppearanceMode,
): AppearancePalette {
  const source = mode === "dark" ? DEFAULT_DARK_PALETTE : DEFAULT_LIGHT_PALETTE;
  return { ...source };
}

export function createDefaultAppearanceSettings(): AppearanceSettings {
  return {
    ...DEFAULT_APPEARANCE_SETTINGS,
    lightPalette: createDefaultAppearancePalette("light"),
    darkPalette: createDefaultAppearancePalette("dark"),
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function clampRounded(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }
  return Math.round(clamp(value, min, max));
}

function normalizeString(value: unknown, fallback: string): string {
  if (typeof value !== "string") {
    return fallback;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : fallback;
}

function normalizeHexPair(value: string): string {
  return value.length === 1 ? `${value}${value}` : value;
}

export function normalizeHexColor(value: unknown, fallback: string): string {
  if (typeof value !== "string") {
    return fallback.toLowerCase();
  }
  const trimmed = value.trim().toLowerCase();
  const match = trimmed.match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!match) {
    return fallback.toLowerCase();
  }
  const hex = match[1];
  if (hex.length === 3) {
    return `#${normalizeHexPair(hex[0] ?? "")}${normalizeHexPair(hex[1] ?? "")}${normalizeHexPair(hex[2] ?? "")}`;
  }
  return `#${hex}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function normalizeAppearancePalette(
  value: unknown,
  fallback: AppearancePalette,
): AppearancePalette {
  const record = isRecord(value) ? value : {};
  return {
    accentColor: normalizeHexColor(record.accentColor, fallback.accentColor),
    backgroundColor: normalizeHexColor(record.backgroundColor, fallback.backgroundColor),
    foregroundColor: normalizeHexColor(record.foregroundColor, fallback.foregroundColor),
  };
}

export function normalizeAppearanceSettings(value: unknown): AppearanceSettings {
  const record = isRecord(value) ? value : {};
  const fallback = createDefaultAppearanceSettings();
  const mode =
    record.mode === "light" || record.mode === "dark" || record.mode === "system"
      ? record.mode
      : fallback.mode;
  return {
    mode,
    lightPalette: normalizeAppearancePalette(record.lightPalette, fallback.lightPalette),
    darkPalette: normalizeAppearancePalette(record.darkPalette, fallback.darkPalette),
    uiFontFamily: normalizeString(record.uiFontFamily, fallback.uiFontFamily),
    codeFontFamily: normalizeString(record.codeFontFamily, fallback.codeFontFamily),
    uiFontSize: clampRounded(
      typeof record.uiFontSize === "number" ? record.uiFontSize : fallback.uiFontSize,
      13,
      19,
    ),
    codeFontSize: clampRounded(
      typeof record.codeFontSize === "number" ? record.codeFontSize : fallback.codeFontSize,
      12,
      17,
    ),
    contrast: clampRounded(
      typeof record.contrast === "number" ? record.contrast : fallback.contrast,
      20,
      90,
    ),
    translucentSidebar:
      typeof record.translucentSidebar === "boolean"
        ? record.translucentSidebar
        : fallback.translucentSidebar,
  };
}

export function resolveAppearanceMode(
  mode: AppearanceMode,
  systemMode: ResolvedAppearanceMode,
): ResolvedAppearanceMode {
  return mode === "system" ? systemMode : mode;
}

interface RgbColor {
  r: number;
  g: number;
  b: number;
}

function hexToRgb(hex: string): RgbColor {
  const normalized = normalizeHexColor(hex, "#000000").slice(1);
  const r = Number.parseInt(normalized.slice(0, 2), 16);
  const g = Number.parseInt(normalized.slice(2, 4), 16);
  const b = Number.parseInt(normalized.slice(4, 6), 16);
  return { r, g, b };
}

function rgbToHex(color: RgbColor): string {
  const toHex = (value: number) => clampRounded(value, 0, 255).toString(16).padStart(2, "0");
  return `#${toHex(color.r)}${toHex(color.g)}${toHex(color.b)}`;
}

function rgba(color: string, alpha: number): string {
  const rgb = hexToRgb(color);
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${clamp(alpha, 0, 1).toFixed(3)})`;
}

function mix(left: string, right: string, ratio: number): string {
  const amount = clamp(ratio, 0, 1);
  const start = hexToRgb(left);
  const end = hexToRgb(right);
  return rgbToHex({
    r: start.r + (end.r - start.r) * amount,
    g: start.g + (end.g - start.g) * amount,
    b: start.b + (end.b - start.b) * amount,
  });
}

function luminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const linearize = (value: number) => {
    const channel = value / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
}

function pickOnColor(hex: string, light: string, dark: string): string {
  return luminance(hex) > 0.42 ? dark : light;
}

function buildShadow(color: string, blur: number, spread: number, alpha: number, y: number): string {
  const rgb = hexToRgb(color);
  return `0 ${y}px ${blur}px ${spread}px rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${clamp(alpha, 0, 1).toFixed(3)})`;
}

function activePalette(
  settings: AppearanceSettings,
  resolvedMode: ResolvedAppearanceMode,
): AppearancePalette {
  return resolvedMode === "dark" ? settings.darkPalette : settings.lightPalette;
}

export function buildAppearanceTheme(
  settings: AppearanceSettings,
  resolvedMode: ResolvedAppearanceMode,
): AppearanceThemeTokens {
  const contrast = settings.contrast / 100;
  const palette = activePalette(settings, resolvedMode);
  const accent = palette.accentColor;
  const background = palette.backgroundColor;
  const foreground = palette.foregroundColor;
  const lightReference = "#ffffff";
  const darkReference = "#090909";

  if (resolvedMode === "dark") {
    const surface = mix(background, lightReference, 0.08 + contrast * 0.10);
    const surfaceElevated = mix(surface, lightReference, 0.06 + contrast * 0.05);
    const surfaceSubtle = mix(background, lightReference, 0.035 + contrast * 0.05);
    const sidebarSolidBackground = mix(background, lightReference, 0.05 + contrast * 0.06);
    return {
      mode: resolvedMode,
      accent,
      accentSoft: mix(accent, surface, 0.76),
      accentText: pickOnColor(accent, "#fffaf3", "#13201c"),
      appBackground: background,
      appBackgroundOverlay: mix(background, lightReference, 0.016 + contrast * 0.018),
      sidebarBackground: settings.translucentSidebar
        ? rgba(mix(sidebarSolidBackground, lightReference, 0.04), 0.76)
        : sidebarSolidBackground,
      sidebarSolidBackground,
      sidebarHighlight: rgba(lightReference, 0.08 + contrast * 0.04),
      surface,
      surfaceElevated,
      surfaceSubtle,
      surfaceHover: mix(surface, accent, 0.08),
      overlay: rgba(darkReference, 0.56),
      foreground,
      foregroundMuted: mix(foreground, background, 0.42),
      foregroundSoft: mix(foreground, background, 0.58),
      border: mix(background, lightReference, 0.16 + contrast * 0.10),
      borderStrong: mix(background, lightReference, 0.24 + contrast * 0.12),
      divider: mix(background, lightReference, 0.10 + contrast * 0.08),
      focusRing: rgba(accent, 0.34),
      danger: "#f48d8d",
      warn: "#d8b16f",
      success: "#7fc7a0",
      info: "#7fb4ea",
      shadowSm: buildShadow("#000000", 18, -10, 0.42, 10),
      shadowMd: buildShadow("#000000", 36, -12, 0.5, 18),
      shadowLg: buildShadow("#000000", 68, -18, 0.58, 26),
      shadowInset: `inset 0 1px 0 ${rgba(lightReference, 0.045)}`,
      uiFontFamily: settings.uiFontFamily,
      codeFontFamily: settings.codeFontFamily,
      uiFontSize: `${settings.uiFontSize}px`,
      codeFontSize: `${settings.codeFontSize}px`,
      contentSurfaceRadius: "22px",
      radiusSm: "10px",
      radiusMd: "14px",
      radiusLg: "18px",
      radiusXl: "24px",
    };
  }

  const surface = mix(background, lightReference, 0.58 + contrast * 0.12);
  const surfaceElevated = mix(surface, lightReference, 0.28 + contrast * 0.08);
  const surfaceSubtle = mix(background, lightReference, 0.24 + contrast * 0.06);
  const sidebarSolidBackground = mix(background, lightReference, 0.38 + contrast * 0.08);
  return {
    mode: resolvedMode,
    accent,
    accentSoft: mix(accent, surface, 0.84),
    accentText: pickOnColor(accent, "#fffaf3", "#1e1712"),
    appBackground: background,
    appBackgroundOverlay: mix(background, lightReference, 0.08),
    sidebarBackground: settings.translucentSidebar
      ? rgba(mix(sidebarSolidBackground, lightReference, 0.06), 0.84)
      : sidebarSolidBackground,
    sidebarSolidBackground,
    sidebarHighlight: rgba(lightReference, 0.22 + contrast * 0.05),
    surface,
    surfaceElevated,
    surfaceSubtle,
    surfaceHover: mix(surface, accent, 0.06),
    overlay: rgba("#1c1612", 0.16),
    foreground,
    foregroundMuted: mix(foreground, background, 0.52),
    foregroundSoft: mix(foreground, background, 0.68),
    border: mix(background, foreground, 0.12 + contrast * 0.10),
    borderStrong: mix(background, foreground, 0.18 + contrast * 0.12),
    divider: mix(background, foreground, 0.08 + contrast * 0.08),
    focusRing: rgba(accent, 0.28),
    danger: "#c85a55",
    warn: "#b78b3b",
    success: "#3f8962",
    info: "#437bb7",
    shadowSm: buildShadow("#2f2620", 18, -12, 0.08, 10),
    shadowMd: buildShadow("#2f2620", 34, -12, 0.12, 18),
    shadowLg: buildShadow("#2f2620", 60, -18, 0.16, 28),
    shadowInset: `inset 0 1px 0 ${rgba(lightReference, 0.58)}`,
    uiFontFamily: settings.uiFontFamily,
    codeFontFamily: settings.codeFontFamily,
    uiFontSize: `${settings.uiFontSize}px`,
    codeFontSize: `${settings.codeFontSize}px`,
    contentSurfaceRadius: "22px",
    radiusSm: "10px",
    radiusMd: "14px",
    radiusLg: "18px",
    radiusXl: "24px",
  };
}

export function buildAppearanceCssVariables(
  settings: AppearanceSettings,
  resolvedMode: ResolvedAppearanceMode,
): Record<string, string> {
  const tokens = buildAppearanceTheme(settings, resolvedMode);
  return {
    "--theme-app-bg": tokens.appBackground,
    "--theme-app-bg-overlay": tokens.appBackgroundOverlay,
    "--theme-sidebar-bg": tokens.sidebarBackground,
    "--theme-sidebar-solid-bg": tokens.sidebarSolidBackground,
    "--theme-sidebar-highlight": tokens.sidebarHighlight,
    "--theme-surface": tokens.surface,
    "--theme-surface-elevated": tokens.surfaceElevated,
    "--theme-surface-subtle": tokens.surfaceSubtle,
    "--theme-surface-hover": tokens.surfaceHover,
    "--theme-overlay": tokens.overlay,
    "--theme-fg": tokens.foreground,
    "--theme-fg-muted": tokens.foregroundMuted,
    "--theme-fg-soft": tokens.foregroundSoft,
    "--theme-border": tokens.border,
    "--theme-border-strong": tokens.borderStrong,
    "--theme-divider": tokens.divider,
    "--theme-accent": tokens.accent,
    "--theme-accent-soft": tokens.accentSoft,
    "--theme-accent-text": tokens.accentText,
    "--theme-danger": tokens.danger,
    "--theme-warn": tokens.warn,
    "--theme-success": tokens.success,
    "--theme-info": tokens.info,
    "--theme-focus-ring": tokens.focusRing,
    "--theme-shadow-sm": tokens.shadowSm,
    "--theme-shadow-md": tokens.shadowMd,
    "--theme-shadow-lg": tokens.shadowLg,
    "--theme-shadow-inset": tokens.shadowInset,
    "--theme-radius-sm": tokens.radiusSm,
    "--theme-radius-md": tokens.radiusMd,
    "--theme-radius-lg": tokens.radiusLg,
    "--theme-radius-xl": tokens.radiusXl,
    "--theme-content-surface-radius": tokens.contentSurfaceRadius,
    "--theme-ui-font-family": tokens.uiFontFamily,
    "--theme-code-font-family": tokens.codeFontFamily,
    "--theme-ui-font-size": tokens.uiFontSize,
    "--theme-code-font-size": tokens.codeFontSize,
    "--theme-contrast": `${settings.contrast}`,
    "--app-base-bg": tokens.appBackground,
    "--app-sidebar-bg": tokens.sidebarSolidBackground,
    "--app-base-acrylic-bg": rgba(tokens.appBackgroundOverlay, resolvedMode === "dark" ? 0.82 : 0.72),
    "--app-sidebar-acrylic-bg": tokens.sidebarBackground,
    "--app-acrylic-border": resolvedMode === "dark" ? rgba("#ffffff", 0.10) : rgba("#ffffff", 0.34),
    "--app-acrylic-highlight": tokens.sidebarHighlight,
    "--app-acrylic-shadow": tokens.shadowSm,
    "--content-surface-bg": tokens.surface,
    "--content-surface-radius": tokens.contentSurfaceRadius,
    "--content-surface-border": tokens.border,
    "--content-surface-shadow": `${tokens.shadowMd}, ${tokens.shadowInset}`,
  };
}
