import type { CodexDesktopApi } from "../../shared/appserver";
import {
  buildAppearanceCssVariables,
  createDefaultAppearanceSettings,
  normalizeAppearanceSettings,
  resolveAppearanceMode,
  type AppearanceSettings,
  type ResolvedAppearanceMode,
} from "../../shared/appearance";

function getThemeRoot(root: HTMLElement): HTMLElement {
  return root.ownerDocument?.documentElement ?? root;
}

export function getSystemAppearanceMode(
  win: Window | undefined | null,
): ResolvedAppearanceMode {
  return win?.matchMedia?.("(prefers-color-scheme: dark)")?.matches ? "dark" : "light";
}

export function applyAppearanceToRoot(
  root: HTMLElement,
  settings: AppearanceSettings,
  systemMode: ResolvedAppearanceMode,
): ResolvedAppearanceMode {
  const target = getThemeRoot(root);
  const normalized = normalizeAppearanceSettings(settings);
  const resolvedMode = resolveAppearanceMode(normalized.mode, systemMode);
  const variables = buildAppearanceCssVariables(normalized, resolvedMode);

  target.dataset.theme = resolvedMode;
  target.dataset.themeMode = normalized.mode;
  target.dataset.themeResolved = resolvedMode;
  target.dataset.themePreference = normalized.mode;
  target.dataset.sidebarStyle = normalized.translucentSidebar ? "translucent" : "solid";

  for (const [name, value] of Object.entries(variables)) {
    target.style.setProperty(name, value);
  }

  return resolvedMode;
}

export async function bootstrapAppearanceToRoot(
  root: HTMLElement,
  api: Pick<CodexDesktopApi, "readAppearanceSettings"> | null | undefined,
): Promise<AppearanceSettings> {
  let settings = createDefaultAppearanceSettings();
  try {
    if (api?.readAppearanceSettings) {
      settings = normalizeAppearanceSettings(await api.readAppearanceSettings());
    }
  } catch {
    // Fall back to defaults so the renderer always boots with a valid theme.
  }
  applyAppearanceToRoot(root, settings, getSystemAppearanceMode(root.ownerDocument?.defaultView));
  return settings;
}

export function watchSystemAppearance(
  win: Window | undefined | null,
  onChange: (mode: ResolvedAppearanceMode) => void,
): () => void {
  const media = win?.matchMedia?.("(prefers-color-scheme: dark)") ?? null;
  if (!media) {
    return () => {};
  }
  const sync = () => onChange(media.matches ? "dark" : "light");
  media.addEventListener("change", sync);
  return () => {
    media.removeEventListener("change", sync);
  };
}
