import { access } from "node:fs/promises";
import { dirname, resolve } from "node:path";

async function pathExists(targetPath: string): Promise<boolean> {
  try {
    await access(targetPath);
    return true;
  } catch {
    return false;
  }
}

export async function resolveOpenPathTarget(targetPath: string): Promise<string> {
  const resolvedTarget = resolve(targetPath);
  if (await pathExists(resolvedTarget)) {
    return resolvedTarget;
  }

  let current = dirname(resolvedTarget);
  let previous = resolvedTarget;
  while (current !== previous) {
    if (await pathExists(current)) {
      return current;
    }
    previous = current;
    current = dirname(current);
  }

  return resolvedTarget;
}
