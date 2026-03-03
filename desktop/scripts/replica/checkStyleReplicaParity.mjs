import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const desktopRoot = path.resolve(currentDir, "../..");
const repoRoot = path.resolve(desktopRoot, "..");
const uiRoot = path.resolve(desktopRoot, "src/renderer/src/ui");
const baselineMetricsPath = path.resolve(repoRoot, "baseline/sources/style-metrics.json");
const styleSurfaceMapPath = path.resolve(repoRoot, "baseline/analysis/style-surface-map.md");

if (!fs.existsSync(uiRoot)) {
  console.log(
    "[check:style-replica-parity] ui/ style layer not present; legacy renderer replica check skipped.",
  );
  process.exit(0);
}

function toRepoPath(filePath) {
  return path.relative(repoRoot, filePath).replaceAll("\\", "/");
}

function readUtf8(filePath, label, errors) {
  if (!fs.existsSync(filePath)) {
    errors.push(`Missing ${label}: ${toRepoPath(filePath)}`);
    return null;
  }
  return fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/u, "");
}

function readJson(filePath, label, errors) {
  const raw = readUtf8(filePath, label, errors);
  if (raw === null) {
    return null;
  }
  try {
    return JSON.parse(raw);
  } catch (error) {
    errors.push(`Invalid JSON in ${label}: ${error.message}`);
    return null;
  }
}

function walkCssFiles(dirPath) {
  const files = [];
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    const absolutePath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      files.push(...walkCssFiles(absolutePath));
      continue;
    }
    if (entry.isFile() && absolutePath.endsWith(".css")) {
      files.push(absolutePath);
    }
  }
  return files;
}

function countMatches(text, pattern) {
  return [...text.matchAll(pattern)].length;
}

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
}

function collectHostSet(cssText) {
  const hosts = new Set();
  const hostPattern = /data-codex-window-type\s*=\s*["']?([a-z-]+)/gu;
  let match = hostPattern.exec(cssText);
  while (match !== null) {
    hosts.add(match[1]);
    match = hostPattern.exec(cssText);
  }
  return hosts;
}

function buildThresholds(metrics) {
  const baselineVars = Number(metrics.css_variable_count) || 0;
  const baselineVscodeRefs = Number(metrics.vscode_var_reference_count) || 0;
  const baselineContainer = Number(metrics.container_query_count) || 0;
  const baselineMedia = Number(metrics.media_query_count) || 0;
  const baselineReduced = Number(metrics.reduced_motion_query_count) || 0;
  const baselineForced = Number(metrics.forced_colors_query_count) || 0;

  return {
    vars: Math.max(1, Math.floor(baselineVars * 0.05)),
    vscodeRefs: Math.max(1, Math.floor(baselineVscodeRefs * 0.01)),
    container: Math.max(1, Math.floor(baselineContainer * 0.1)),
    media: Math.max(1, Math.floor(baselineMedia * 0.05)),
    reduced: baselineReduced > 0 ? 1 : 0,
    forced: baselineForced > 0 ? 1 : 0,
  };
}

function normalizeSelectorToken(token) {
  return token.replace(/\s+/gu, " ").trim();
}

function isLikelySelectorToken(token) {
  if (token.length === 0) {
    return false;
  }
  if (/^[A-Za-z]:[\\/]/u.test(token)) {
    return false;
  }
  if (/^[.#[:_]/u.test(token)) {
    return true;
  }
  if (/^[a-zA-Z]/u.test(token)) {
    return /[.[#:*\s]/u.test(token);
  }
  return false;
}

function expandStateAlternatives(token) {
  const marker = "[data-state=";
  const markerIndex = token.indexOf(marker);
  if (markerIndex === -1 || !token.includes("|")) {
    return [token];
  }
  const start = markerIndex + marker.length;
  const end = token.indexOf("]", start);
  if (end === -1) {
    return [token];
  }
  const stateExpr = token.slice(start, end);
  if (!stateExpr.includes("|")) {
    return [token];
  }
  return stateExpr.split("|").map((state) => `${token.slice(0, start)}${state}${token.slice(end)}`);
}

function tokenToRegex(token) {
  let pattern = escapeRegex(token);
  pattern = pattern.replaceAll("\\.\\.\\.", "[\\s\\S]*");
  pattern = pattern.replaceAll("\\*", "[^\\s,{>+~]*");
  return new RegExp(pattern, "u");
}

function collectRequiredSelectors(mapMarkdown) {
  const tokens = [];
  const backtickPattern = /`([^`]+)`/gu;
  let match = backtickPattern.exec(mapMarkdown);
  while (match !== null) {
    const rawToken = normalizeSelectorToken(match[1]);
    if (!isLikelySelectorToken(rawToken)) {
      match = backtickPattern.exec(mapMarkdown);
      continue;
    }
    tokens.push(...expandStateAlternatives(rawToken));
    match = backtickPattern.exec(mapMarkdown);
  }
  return [...new Set(tokens)];
}

function collectSelectorCoverage(requiredSelectors, cssText) {
  const missing = [];
  for (const selector of requiredSelectors) {
    if (selector.includes("*") || selector.includes("...")) {
      const regex = tokenToRegex(selector);
      if (!regex.test(cssText)) {
        missing.push(selector);
      }
      continue;
    }
    if (!cssText.includes(selector)) {
      missing.push(selector);
    }
  }
  return missing;
}

const errors = [];

const baselineMetrics = readJson(baselineMetricsPath, "style-metrics.json", errors);
const surfaceMapMarkdown = readUtf8(styleSurfaceMapPath, "style-surface-map.md", errors);

if (!fs.existsSync(uiRoot)) {
  errors.push(`Missing ui root directory: ${toRepoPath(uiRoot)}`);
}

const cssFiles = fs.existsSync(uiRoot) ? walkCssFiles(uiRoot) : [];
if (cssFiles.length === 0) {
  errors.push(`No CSS files found under: ${toRepoPath(uiRoot)}`);
}

const cssText = cssFiles.map((filePath) => fs.readFileSync(filePath, "utf8")).join("\n");

const localMetrics = {
  cssVariableCount: countMatches(cssText, /--[a-zA-Z0-9_-]+\s*:/gu),
  vscodeVarReferenceCount: countMatches(cssText, /var\(\s*--vscode-[a-zA-Z0-9_-]+/gu),
  containerQueryCount: countMatches(cssText, /@container\b/gu),
  mediaQueryCount: countMatches(cssText, /@media\b/gu),
  reducedMotionQueryCount: countMatches(cssText, /prefers-reduced-motion\s*:\s*reduce/gu),
  forcedColorsQueryCount: countMatches(cssText, /forced-colors\s*:\s*active/gu),
  hostTypes: [...collectHostSet(cssText)].sort(),
};

if (baselineMetrics !== null) {
  const thresholds = buildThresholds(baselineMetrics);

  if (localMetrics.cssVariableCount < thresholds.vars) {
    errors.push(
      `CSS variable declarations too low: local=${localMetrics.cssVariableCount}, baseline=${baselineMetrics.css_variable_count}, required>=${thresholds.vars}`,
    );
  }

  if (localMetrics.vscodeVarReferenceCount < thresholds.vscodeRefs) {
    errors.push(
      `VSCode var references too low: local=${localMetrics.vscodeVarReferenceCount}, baseline=${baselineMetrics.vscode_var_reference_count}, required>=${thresholds.vscodeRefs}`,
    );
  }

  if (localMetrics.containerQueryCount < thresholds.container) {
    errors.push(
      `Container query count too low: local=${localMetrics.containerQueryCount}, baseline=${baselineMetrics.container_query_count}, required>=${thresholds.container}`,
    );
  }

  if (localMetrics.mediaQueryCount < thresholds.media) {
    errors.push(
      `Media query count too low: local=${localMetrics.mediaQueryCount}, baseline=${baselineMetrics.media_query_count}, required>=${thresholds.media}`,
    );
  }

  if (localMetrics.reducedMotionQueryCount < thresholds.reduced) {
    errors.push(
      `Reduced-motion query missing: local=${localMetrics.reducedMotionQueryCount}, baseline=${baselineMetrics.reduced_motion_query_count}`,
    );
  }

  if (localMetrics.forcedColorsQueryCount < thresholds.forced) {
    errors.push(
      `Forced-colors query missing: local=${localMetrics.forcedColorsQueryCount}, baseline=${baselineMetrics.forced_colors_query_count}`,
    );
  }

  const requiredHostTypes = Object.entries(baselineMetrics.window_type_selector_counts ?? {})
    .filter(([, count]) => Number(count) > 0)
    .map(([hostType]) => hostType);
  const localHostTypes = new Set(localMetrics.hostTypes);
  for (const hostType of requiredHostTypes) {
    if (!localHostTypes.has(hostType)) {
      errors.push(`Missing host branch selector for data-codex-window-type=${hostType}`);
    }
  }
}

let requiredSelectors = [];
let missingSelectors = [];
if (surfaceMapMarkdown !== null) {
  requiredSelectors = collectRequiredSelectors(surfaceMapMarkdown);
  if (requiredSelectors.length === 0) {
    errors.push("No selector tokens parsed from baseline/analysis/style-surface-map.md");
  } else {
    missingSelectors = collectSelectorCoverage(requiredSelectors, cssText);
    if (missingSelectors.length > 0) {
      errors.push(
        `Style surface selector coverage missing (${missingSelectors.length}/${requiredSelectors.length}): ${missingSelectors.slice(0, 12).join(", ")}`,
      );
    }
  }
}

if (errors.length > 0) {
  console.error("[check:style-replica-parity] Replica style parity check failed.");
  for (const error of errors) {
    console.error(`- ${error}`);
  }
  process.exit(1);
}

console.log("[check:style-replica-parity] Passed.");
console.log(
  `[check:style-replica-parity] Summary: cssFiles=${cssFiles.length}, vars=${localMetrics.cssVariableCount}, vscodeRefs=${localMetrics.vscodeVarReferenceCount}, hostBranches=${localMetrics.hostTypes.join(",")}, container=${localMetrics.containerQueryCount}, media=${localMetrics.mediaQueryCount}, reducedMotion=${localMetrics.reducedMotionQueryCount}, forcedColors=${localMetrics.forcedColorsQueryCount}, selectorCoverage=${requiredSelectors.length - missingSelectors.length}/${requiredSelectors.length}`,
);
