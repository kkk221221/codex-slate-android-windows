import { useEffect } from "react";
import type { AppState, SettingsControllerApi } from "../../../logic";
import { SkillsSettingsBody, SkillsSettingsHeader } from "../settings/SettingsScreen";

export function SessionSkillsView({
  ready,
  settings,
  controller,
  currentCwd,
  extraRoots,
}: {
  ready: boolean;
  settings: AppState["settings"];
  controller: SettingsControllerApi;
  currentCwd: string | null;
  extraRoots: string[];
}) {
  const loadSkills = controller.loadSkills;
  const setSkillsScanTargets = controller.setSkillsScanTargets;

  useEffect(() => {
    if (!ready || !currentCwd) {
      return;
    }
    const normalizedExtraRoots = extraRoots.filter((root) => root.trim().length > 0);
    const existingTarget = settings.skills.scanTargets.find((target) => target.cwd === currentCwd);
    const existingRootsKey = (existingTarget?.extraUserRoots ?? []).join("\n");
    const nextRootsKey = normalizedExtraRoots.join("\n");
    if (existingTarget && existingRootsKey === nextRootsKey) {
      return;
    }
    setSkillsScanTargets([
      { cwd: currentCwd, extraUserRoots: normalizedExtraRoots },
      ...settings.skills.scanTargets.filter((target) => target.cwd !== currentCwd),
    ]);
  }, [currentCwd, extraRoots, ready, setSkillsScanTargets, settings.skills.scanTargets]);

  useEffect(() => {
    if (!ready) {
      return;
    }
    const effectiveCwd = currentCwd ?? settings.skills.scanTargets[0]?.cwd ?? null;
    const hasLoadedEffectiveCwd =
      effectiveCwd === null || settings.skills.data.some((entry) => entry.cwd === effectiveCwd);
    if (!hasLoadedEffectiveCwd && !settings.skills.loading) {
      void loadSkills();
      return;
    }
    if (settings.skills.data.length === 0 && !settings.skills.loading) {
      void loadSkills();
    }
  }, [currentCwd, loadSkills, ready, settings.skills.data, settings.skills.loading, settings.skills.scanTargets]);

  const effectiveCwd = currentCwd ?? settings.skills.scanTargets[0]?.cwd ?? null;

  return (
    <div className="settings-main session-main__inline-settings">
      <SkillsSettingsHeader
        onForceRescan={() => void loadSkills({ forceReload: true })}
        forceRescanDisabled={!ready || settings.skills.loading}
        onReload={() => void loadSkills()}
        reloadDisabled={!ready || settings.skills.loading}
      />

      <SkillsSettingsBody settings={settings} controller={controller} currentCwd={effectiveCwd} />
    </div>
  );
}
