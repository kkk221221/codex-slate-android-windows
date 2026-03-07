import { resolve } from "node:path";

export const APP_SERVER_CODEX_HOME_DEFAULT_DIRNAME = ".codex";
export const DESKTOP_STATE_HOME_DEFAULT_DIRNAME = ".codex-full-desktop";

interface ResolveHomeOptions {
  env: NodeJS.ProcessEnv;
  homedirPath: string;
}

export function resolveAppServerCodexHome(options: ResolveHomeOptions): string {
  const fromEnv = options.env.CODEX_HOME?.trim();
  if (fromEnv) {
    return resolve(fromEnv);
  }
  return resolve(options.homedirPath, APP_SERVER_CODEX_HOME_DEFAULT_DIRNAME);
}

export function resolveDesktopStateHome(options: ResolveHomeOptions): string {
  const fromEnv = options.env.CODEX_DESKTOP_HOME?.trim();
  if (fromEnv) {
    return resolve(fromEnv);
  }
  return resolve(options.homedirPath, DESKTOP_STATE_HOME_DEFAULT_DIRNAME);
}
