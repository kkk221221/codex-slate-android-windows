import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import type { AppState, SettingsControllerApi } from "../../../logic";
import {
  buildAppearanceTheme,
  createDefaultAppearancePalette,
  createDefaultAppearanceSettings,
  normalizeHexColor,
  resolveAppearanceMode,
  type AppearanceMode,
  type AppearancePalette,
  type ResolvedAppearanceMode,
} from "../../../shared/appearance";
import { SessionIcon } from "../session/SessionIcon";
import { getSystemAppearanceMode } from "../../theme/appearanceRoot";

const MODE_OPTIONS: Array<{
  key: AppearanceMode;
  label: string;
  icon: Parameters<typeof SessionIcon>[0]["name"];
}> = [
  { key: "light", label: "Light", icon: "lightbulb" },
  { key: "dark", label: "Dark", icon: "circle" },
  { key: "system", label: "System", icon: "settings" },
];

const PALETTE_OPTIONS: Array<{ key: ResolvedAppearanceMode; label: string }> = [
  { key: "light", label: "Light palette" },
  { key: "dark", label: "Dark palette" },
];

function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }
  return Math.min(max, Math.max(min, Math.round(value)));
}

function FieldRow({
  label,
  description,
  children,
}: {
  label: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <div className="appearance-settings__field-row">
      <div className="appearance-settings__field-copy">
        <div className="appearance-settings__field-label">{label}</div>
        <div className="appearance-settings__field-desc">{description}</div>
      </div>
      <div className="appearance-settings__field-control">{children}</div>
    </div>
  );
}

function ColorField({
  label,
  description,
  value,
  onChange,
}: {
  label: string;
  description: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <FieldRow label={label} description={description}>
      <div className="appearance-settings__color-row">
        <label className="appearance-settings__color-picker">
          <span className="appearance-settings__swatch" style={{ background: value }} />
          <input
            className="appearance-settings__color-input-native"
            type="color"
            value={value}
            onChange={(event) => onChange(event.target.value)}
            aria-label={`${label} color`}
          />
        </label>
        <input
          className="appearance-settings__input appearance-settings__hex-input"
          type="text"
          spellCheck={false}
          value={value}
          onChange={(event) => onChange(normalizeHexColor(event.target.value, value))}
          aria-label={`${label} hex value`}
        />
      </div>
    </FieldRow>
  );
}

function RangeField({
  label,
  description,
  min,
  max,
  value,
  unit,
  onChange,
}: {
  label: string;
  description: string;
  min: number;
  max: number;
  value: number;
  unit: string;
  onChange: (value: number) => void;
}) {
  return (
    <FieldRow label={label} description={description}>
      <div className="appearance-settings__range-row">
        <input
          className="appearance-settings__range"
          type="range"
          min={min}
          max={max}
          step={1}
          value={value}
          onChange={(event) => onChange(Number(event.target.value))}
          aria-label={label}
        />
        <label className="appearance-settings__number-wrap">
          <input
            className="appearance-settings__number"
            type="number"
            min={min}
            max={max}
            step={1}
            value={value}
            onChange={(event) => onChange(Number(event.target.value))}
          />
          <span className="appearance-settings__number-unit">{unit}</span>
        </label>
      </div>
    </FieldRow>
  );
}

export function AppearanceSettings({
  settings,
  controller,
}: {
  settings: AppState["settings"];
  controller: SettingsControllerApi;
}) {
  const appearanceState = settings.appearance;
  const data = appearanceState.data;
  const systemMode = getSystemAppearanceMode(typeof window !== "undefined" ? window : null);
  const resolvedMode = resolveAppearanceMode(data.mode, systemMode);
  const [paletteMode, setPaletteMode] = useState<ResolvedAppearanceMode>(resolvedMode);

  useEffect(() => {
    if (appearanceState.lastLoadedAt !== null || appearanceState.lastSavedAt !== null) {
      setPaletteMode(resolvedMode);
    }
  }, [appearanceState.lastLoadedAt, appearanceState.lastSavedAt, resolvedMode]);

  const activePalette = paletteMode === "dark" ? data.darkPalette : data.lightPalette;
  const previewTokens = useMemo(() => buildAppearanceTheme(data, resolvedMode), [data, resolvedMode]);
  const previewLabel = data.mode === "system" ? `System (${resolvedMode})` : resolvedMode === "dark" ? "Dark" : "Light";
  const busy = appearanceState.loading || appearanceState.saving;

  const updatePalette = (patch: Partial<AppearancePalette>) => {
    const nextPalette = { ...activePalette, ...patch };
    controller.updateAppearance(
      paletteMode === "dark" ? { darkPalette: nextPalette } : { lightPalette: nextPalette },
    );
  };

  const resetPalette = () => {
    if (paletteMode === "dark") {
      controller.updateAppearance({ darkPalette: createDefaultAppearancePalette("dark") });
      return;
    }
    controller.updateAppearance({ lightPalette: createDefaultAppearancePalette("light") });
  };

  const resetAll = () => {
    controller.updateAppearance(createDefaultAppearanceSettings());
    setPaletteMode(resolveAppearanceMode(createDefaultAppearanceSettings().mode, systemMode));
  };

  return (
    <div className="appearance-settings settings-body settings-body--appearance">
      <section className="appearance-settings__hero generic-card">
        <div className="appearance-settings__hero-copy">
          <div className="appearance-settings__eyebrow">Appearance</div>
          <div className="appearance-settings__title">Unified desktop styling</div>
          <div className="appearance-settings__desc">
            One token set now drives shell surfaces, controls, settings pages, and the main session UI. Edit live here, then save once to persist it in desktop state.
          </div>
          <div className="appearance-settings__status-row">
            <div className="appearance-settings__status">
              <SessionIcon name="sparkles" size={14} />
              <span>Active mode: {previewLabel}</span>
            </div>
            <div className="appearance-settings__status appearance-settings__status--subtle">
              <SessionIcon name="lightbulb" size={14} />
              <span>Editing: {paletteMode === "dark" ? "Dark palette" : "Light palette"}</span>
            </div>
          </div>
        </div>

        <div className="appearance-settings__hero-actions">
          <div className="appearance-settings__mode-group" role="radiogroup" aria-label="Theme mode">
            {MODE_OPTIONS.map((option) => {
              const selected = data.mode === option.key;
              return (
                <button
                  key={option.key}
                  type="button"
                  className={`appearance-settings__mode-button${selected ? " is-selected" : ""}`}
                  aria-pressed={selected ? "true" : "false"}
                  onClick={() => {
                    controller.updateAppearance({ mode: option.key });
                    setPaletteMode(resolveAppearanceMode(option.key, systemMode));
                  }}
                >
                  <SessionIcon name={option.icon} size={14} />
                  <span>{option.label}</span>
                </button>
              );
            })}
          </div>

          <div className="appearance-settings__palette-tabs" role="tablist" aria-label="Palette editor">
            {PALETTE_OPTIONS.map((option) => {
              const selected = paletteMode === option.key;
              return (
                <button
                  key={option.key}
                  type="button"
                  role="tab"
                  aria-selected={selected ? "true" : "false"}
                  className={`appearance-settings__palette-tab${selected ? " is-selected" : ""}`}
                  onClick={() => setPaletteMode(option.key)}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      <section className="appearance-settings__preview-card generic-card">
        <div className="appearance-settings__preview-top">
          <div className="appearance-settings__preview-chip-row">
            <span className="appearance-settings__preview-chip appearance-settings__preview-chip--accent">
              Accent {activePalette.accentColor}
            </span>
            <span className="appearance-settings__preview-chip">{paletteMode === "dark" ? "Dark" : "Light"} palette</span>
            <span className="appearance-settings__preview-chip">{data.translucentSidebar ? "Translucent sidebar" : "Solid sidebar"}</span>
          </div>
          <div className="appearance-settings__preview-actions">
            <button type="button" className="secondary-btn secondary-btn--muted" onClick={resetPalette}>
              Reset palette
            </button>
            <button type="button" className="secondary-btn secondary-btn--muted" onClick={resetAll}>
              Reset all
            </button>
          </div>
        </div>

        <div
          className="appearance-settings__preview-shell"
          style={
            {
              "--appearance-preview-sidebar": previewTokens.sidebarBackground,
              "--appearance-preview-surface": previewTokens.surface,
              "--appearance-preview-elevated": previewTokens.surfaceElevated,
              "--appearance-preview-border": previewTokens.border,
              "--appearance-preview-divider": previewTokens.divider,
              "--appearance-preview-foreground": previewTokens.foreground,
              "--appearance-preview-muted": previewTokens.foregroundMuted,
              "--appearance-preview-accent": previewTokens.accent,
              "--appearance-preview-accent-soft": previewTokens.accentSoft,
              "--appearance-preview-accent-text": previewTokens.accentText,
            } as CSSProperties
          }
        >
          <aside className="appearance-settings__preview-sidebar">
            <div className="appearance-settings__preview-sidebar-dot-row">
              <span />
              <span />
              <span />
            </div>
            <div className="appearance-settings__preview-sidebar-line is-active">New thread</div>
            <div className="appearance-settings__preview-sidebar-line">Workspace</div>
            <div className="appearance-settings__preview-sidebar-line">Settings</div>
          </aside>
          <div className="appearance-settings__preview-main">
            <div className="appearance-settings__preview-toolbar">
              <span className="appearance-settings__preview-pill">Open</span>
              <span className="appearance-settings__preview-pill">Commit</span>
              <span className="appearance-settings__preview-pill is-accent">Appearance</span>
            </div>
            <div className="appearance-settings__preview-card-surface">
              <div className="appearance-settings__preview-card-title">Theme preview</div>
              <div className="appearance-settings__preview-card-copy">
                Buttons, cards, menus, code surfaces, and shell chrome all inherit this token set.
              </div>
              <div className="appearance-settings__preview-code">
                <div className="appearance-settings__preview-code-line">
                  <span className="appearance-settings__preview-code-line--accent">const</span>
                  <span>themePreview = {"{"}</span>
                </div>
                <div className="appearance-settings__preview-code-line">
                  <span>  surface: "{resolvedMode === "dark" ? "sidebar-elevated" : "sidebar"}",</span>
                </div>
                <div className="appearance-settings__preview-code-line">
                  <span>  accent: "{activePalette.accentColor}",</span>
                </div>
                <div className="appearance-settings__preview-code-line">
                  <span>  contrast: {data.contrast},</span>
                </div>
                <div className="appearance-settings__preview-code-line">
                  <span>{"}"}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="generic-card appearance-settings__fields">
        <div className="appearance-settings__section-heading">
          <div className="appearance-settings__section-title">Palette</div>
          <div className="appearance-settings__section-sub">Color slots for the selected palette feed accent, background, foreground, borders, and surface derivation.</div>
        </div>

        <ColorField
          label="Accent"
          description="Primary action and selection color."
          value={activePalette.accentColor}
          onChange={(value) => updatePalette({ accentColor: value })}
        />
        <ColorField
          label="Background"
          description="Window shell and low-elevation surface base."
          value={activePalette.backgroundColor}
          onChange={(value) => updatePalette({ backgroundColor: value })}
        />
        <ColorField
          label="Foreground"
          description="Primary text color for the selected palette."
          value={activePalette.foregroundColor}
          onChange={(value) => updatePalette({ foregroundColor: value })}
        />

        <div className="appearance-settings__section-heading appearance-settings__section-heading--spaced">
          <div className="appearance-settings__section-title">Typography and density</div>
          <div className="appearance-settings__section-sub">These values apply live across shell chrome, settings, transcript code blocks, menus, and cards.</div>
        </div>

        <FieldRow
          label="UI font family"
          description="Interface font used across navigation, settings, toolbars, and cards."
        >
          <input
            className="appearance-settings__input appearance-settings__font"
            type="text"
            spellCheck={false}
            value={data.uiFontFamily}
            onChange={(event) => controller.updateAppearance({ uiFontFamily: event.target.value })}
          />
        </FieldRow>

        <FieldRow
          label="Code font family"
          description="Monospaced font used for code, diffs, and structured output."
        >
          <input
            className="appearance-settings__input appearance-settings__font"
            type="text"
            spellCheck={false}
            value={data.codeFontFamily}
            onChange={(event) => controller.updateAppearance({ codeFontFamily: event.target.value })}
          />
        </FieldRow>

        <RangeField
          label="UI font size"
          description="Base interface size."
          min={13}
          max={19}
          unit="px"
          value={data.uiFontSize}
          onChange={(value) => controller.updateAppearance({ uiFontSize: clampNumber(value, 13, 19) })}
        />
        <RangeField
          label="Code font size"
          description="Base size for code and diffs."
          min={12}
          max={17}
          unit="px"
          value={data.codeFontSize}
          onChange={(value) => controller.updateAppearance({ codeFontSize: clampNumber(value, 12, 17) })}
        />
        <RangeField
          label="Contrast"
          description="Controls border strength and separation between surfaces."
          min={20}
          max={90}
          unit=""
          value={data.contrast}
          onChange={(value) => controller.updateAppearance({ contrast: clampNumber(value, 20, 90) })}
        />

        <FieldRow
          label="Translucent sidebar"
          description="Blend the left rail into the shell instead of using a flat opaque fill."
        >
          <button
            type="button"
            className={`toggle36 appearance-settings__toggle${data.translucentSidebar ? " is-on" : ""}`}
            aria-pressed={data.translucentSidebar ? "true" : "false"}
            onClick={() => controller.updateAppearance({ translucentSidebar: !data.translucentSidebar })}
          >
            <span className="toggle36__knob" />
          </button>
        </FieldRow>
      </section>

      <section className="appearance-settings__footer-card generic-card">
        <div className="appearance-settings__footer-copy">
          <div className="appearance-settings__footer-title">Persistence</div>
          <div className="appearance-settings__footer-note">
            Changes preview immediately in this renderer. Save once to persist them into desktop-owned state for future launches.
          </div>
          {appearanceState.saveNote ? (
            <div className="appearance-settings__feedback is-success">{appearanceState.saveNote}</div>
          ) : null}
          {appearanceState.error ? (
            <div className="appearance-settings__feedback is-error">{appearanceState.error}</div>
          ) : null}
        </div>
        <div className="appearance-settings__footer-actions">
          <button
            type="button"
            className="secondary-btn"
            disabled={busy}
            onClick={() => void controller.loadAppearance()}
          >
            Reload saved
          </button>
          <button
            type="button"
            className="secondary-btn secondary-btn--primary"
            disabled={busy}
            onClick={() => void controller.saveAppearance()}
          >
            {appearanceState.saving ? "Saving..." : "Save appearance"}
          </button>
        </div>
      </section>
    </div>
  );
}
