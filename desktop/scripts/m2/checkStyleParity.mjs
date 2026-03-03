import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const desktopRoot = path.resolve(currentDir, "../..");
const repoRoot = path.resolve(desktopRoot, "..");
const baselineSourcesRoot = path.resolve(repoRoot, "baseline/sources");
const uiRoot = path.resolve(desktopRoot, "src/renderer/src/ui");
const tokenRoot = path.resolve(uiRoot, "tokens");

if (!fs.existsSync(uiRoot)) {
  console.log("[check:style-parity] ui/ style layer not present; legacy renderer parity check skipped.");
  process.exit(0);
}

const TOKEN_LAYER_FILE_MAP = {
  primitive: "primitive.css",
  semantic: "semantic.css",
  app_token: "app.css",
  vscode_bridge: "vscode.css",
};

const REQUIRED_TOKEN_LAYERS = Object.keys(TOKEN_LAYER_FILE_MAP);

function toDisplayPath(filePath) {
  return path.relative(desktopRoot, filePath).replaceAll("\\", "/");
}

function readText(filePath, label, violations) {
  if (!fs.existsSync(filePath)) {
    violations.push(`[baseline] Missing ${label}: ${path.relative(repoRoot, filePath).replaceAll("\\", "/")}`);
    return null;
  }
  return fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/u, "");
}

function readJson(filePath, label, violations) {
  const raw = readText(filePath, label, violations);
  if (raw === null) {
    return null;
  }
  try {
    return JSON.parse(raw);
  } catch (error) {
    violations.push(`[baseline] Invalid JSON in ${label}: ${error.message}`);
    return null;
  }
}

function walkCssFiles(dirPath) {
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  const files = [];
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

function collectLinesMatching(text, pattern) {
  const lines = text.split(/\r?\n/u);
  const matched = [];
  for (let index = 0; index < lines.length; index += 1) {
    pattern.lastIndex = 0;
    if (pattern.test(lines[index])) {
      matched.push(index + 1);
    }
  }
  return matched;
}

function collectDeclaredVariables(cssText) {
  const declarations = new Set();
  const declarationPattern = /(--[a-zA-Z0-9-_]+)\s*:/gu;
  let match = declarationPattern.exec(cssText);
  while (match !== null) {
    declarations.add(match[1]);
    match = declarationPattern.exec(cssText);
  }
  return declarations;
}

function collectReferencedVariables(cssText) {
  const references = new Set();
  const referencePattern = /var\(\s*(--[a-zA-Z0-9-_]+)\b/gu;
  let match = referencePattern.exec(cssText);
  while (match !== null) {
    references.add(match[1]);
    match = referencePattern.exec(cssText);
  }
  return references;
}

function collectKeyframesWithLine(cssText) {
  const keyframes = new Map();
  const keyframePattern = /@keyframes\s+([_a-zA-Z0-9-]+)/gu;
  const lines = cssText.split(/\r?\n/u);
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    keyframePattern.lastIndex = 0;
    const match = keyframePattern.exec(line);
    if (match !== null) {
      keyframes.set(match[1], index + 1);
    }
  }
  return keyframes;
}

function collectAnimationBindings(cssText) {
  const bindings = {
    shorthand: [],
    longhand: {
      "animation-name": [],
      "animation-duration": [],
      "animation-timing-function": [],
      "animation-delay": [],
      "animation-iteration-count": [],
      "animation-fill-mode": [],
    },
  };

  const lines = cssText.split(/\r?\n/u);
  const shorthandPattern = /\banimation\s*:\s*([^;]+);/u;

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];

    const shorthandMatch = shorthandPattern.exec(line);
    if (shorthandMatch !== null) {
      bindings.shorthand.push({
        line: index + 1,
        value: shorthandMatch[1].trim(),
      });
    }

    for (const propertyName of Object.keys(bindings.longhand)) {
      const longhandPattern = new RegExp(`\\b${propertyName}\\s*:\\s*([^;]+);`, "u");
      const longhandMatch = longhandPattern.exec(line);
      if (longhandMatch !== null) {
        bindings.longhand[propertyName].push({
          line: index + 1,
          value: longhandMatch[1].trim(),
        });
      }
    }
  }

  return bindings;
}

function hasDurationInShorthand(value) {
  return /(^|\s)\d*\.?\d+m?s(\s|$)/u.test(value);
}

function hasTimingFunctionInShorthand(value) {
  return /(linear|ease|ease-in|ease-out|ease-in-out|step-start|step-end|cubic-bezier\(|steps\()/u.test(value);
}

function hasIterationCountInShorthand(value) {
  return /(^|\s)(infinite|\d*\.?\d+)(\s|$)/u.test(value);
}

function collectHostTypesFromBaseline(hostSnippetText) {
  const hostPattern = /data-codex-window-type\s*=\s*["']?([a-z-]+)/gu;
  const hostTypes = new Set();
  let match = hostPattern.exec(hostSnippetText);
  while (match !== null) {
    hostTypes.add(match[1]);
    match = hostPattern.exec(hostSnippetText);
  }
  return hostTypes;
}

function runTokenChecks(violations) {
  const summaryPath = path.resolve(baselineSourcesRoot, "token-layer-summary.json");
  const summary = readJson(summaryPath, "token-layer-summary.json", violations);

  if (summary !== null) {
    const baselineLayers = new Set(
      summary
        .filter((item) => item !== null && typeof item === "object" && typeof item.layer === "string")
        .map((item) => item.layer),
    );

    for (const layer of REQUIRED_TOKEN_LAYERS) {
      if (!baselineLayers.has(layer)) {
        violations.push(`[token] Missing layer "${layer}" in baseline/sources/token-layer-summary.json`);
      }
    }
  }

  for (const layer of REQUIRED_TOKEN_LAYERS) {
    const baselineLayerFile = path.resolve(baselineSourcesRoot, `token-layer-${layer}.txt`);
    if (!fs.existsSync(baselineLayerFile)) {
      violations.push(`[token] Missing baseline source: baseline/sources/token-layer-${layer}.txt`);
    }
  }

  const tokenFiles = {
    primitive: path.resolve(tokenRoot, TOKEN_LAYER_FILE_MAP.primitive),
    semantic: path.resolve(tokenRoot, TOKEN_LAYER_FILE_MAP.semantic),
    app_token: path.resolve(tokenRoot, TOKEN_LAYER_FILE_MAP.app_token),
    vscode_bridge: path.resolve(tokenRoot, TOKEN_LAYER_FILE_MAP.vscode_bridge),
  };

  const tokenData = {};

  for (const [layer, filePath] of Object.entries(tokenFiles)) {
    if (!fs.existsSync(filePath)) {
      violations.push(`[token] Missing layer file: ${toDisplayPath(filePath)}`);
      continue;
    }
    const content = fs.readFileSync(filePath, "utf8");
    const declarations = collectDeclaredVariables(content);
    const references = collectReferencedVariables(content);
    tokenData[layer] = {
      filePath,
      declarations,
      references,
    };

    if (declarations.size === 0) {
      violations.push(`[token] ${toDisplayPath(filePath)} declares no CSS variables.`);
    }
  }

  const primitiveData = tokenData.primitive;
  if (primitiveData !== undefined) {
    const invalidDeclarations = [...primitiveData.declarations].filter(
      (name) => !name.startsWith("--primitive-"),
    );
    if (invalidDeclarations.length > 0) {
      violations.push(
        `[token] ${toDisplayPath(primitiveData.filePath)} should only declare --primitive-* variables. Found: ${invalidDeclarations.slice(0, 6).join(", ")}`,
      );
    }
    if (primitiveData.references.size > 0) {
      violations.push(
        `[token] ${toDisplayPath(primitiveData.filePath)} should not depend on upper layers via var().`,
      );
    }
  }

  const semanticData = tokenData.semantic;
  if (semanticData !== undefined) {
    const invalidDeclarations = [...semanticData.declarations].filter(
      (name) =>
        !name.startsWith("--color-") && !name.startsWith("--radius-") && !name.startsWith("--shadow-"),
    );
    if (invalidDeclarations.length > 0) {
      violations.push(
        `[token] ${toDisplayPath(semanticData.filePath)} should declare semantic variables (--color-*, --radius-*, --shadow-*). Found: ${invalidDeclarations.slice(0, 6).join(", ")}`,
      );
    }

    const invalidReferences = [...semanticData.references].filter(
      (name) => name.startsWith("--color-token-") || name.startsWith("--vscode-"),
    );
    if (invalidReferences.length > 0) {
      violations.push(
        `[token] ${toDisplayPath(semanticData.filePath)} must not reference app/vscode layers. Found: ${invalidReferences.slice(0, 6).join(", ")}`,
      );
    }
  }

  const appData = tokenData.app_token;
  if (appData !== undefined) {
    const tokenDeclarations = [...appData.declarations].filter((name) => name.startsWith("--color-token-"));
    if (tokenDeclarations.length === 0) {
      violations.push(`[token] ${toDisplayPath(appData.filePath)} must declare at least one --color-token-* variable.`);
    }

    const invalidReferences = [...appData.references].filter((name) => name.startsWith("--primitive-"));
    if (invalidReferences.length > 0) {
      violations.push(
        `[token] ${toDisplayPath(appData.filePath)} must not reference primitive tokens directly. Found: ${invalidReferences.slice(0, 6).join(", ")}`,
      );
    }
  }

  const vscodeData = tokenData.vscode_bridge;
  if (vscodeData !== undefined) {
    const invalidDeclarations = [...vscodeData.declarations].filter((name) => !name.startsWith("--vscode-"));
    if (invalidDeclarations.length > 0) {
      violations.push(
        `[token] ${toDisplayPath(vscodeData.filePath)} should only declare --vscode-* variables. Found: ${invalidDeclarations.slice(0, 6).join(", ")}`,
      );
    }

    const invalidReferences = [...vscodeData.references].filter((name) => name.startsWith("--color-token-"));
    if (invalidReferences.length > 0) {
      violations.push(
        `[token] ${toDisplayPath(vscodeData.filePath)} must not reference app tokens. Found: ${invalidReferences.slice(0, 6).join(", ")}`,
      );
    }
  }
}

function runHostChecks(cssFiles, cssByFile, violations) {
  const hostSnippetsPath = path.resolve(baselineSourcesRoot, "css-host-branch-snippets.txt");
  const hostSnippets = readText(hostSnippetsPath, "css-host-branch-snippets.txt", violations);
  if (hostSnippets === null) {
    return;
  }

  const requiredHostTypes = collectHostTypesFromBaseline(hostSnippets);
  if (requiredHostTypes.size === 0) {
    violations.push("[host] No host branches found in baseline/sources/css-host-branch-snippets.txt");
    return;
  }

  const minimumRequired = ["electron", "browser", "extension"];
  for (const host of minimumRequired) {
    if (!requiredHostTypes.has(host)) {
      violations.push(`[host] Baseline host branch "${host}" missing in css-host-branch-snippets.txt`);
    }
  }

  for (const hostType of requiredHostTypes) {
    const hostPattern = new RegExp(`data-codex-window-type\\s*=\\s*["']?${hostType}["']?`, "u");
    const hits = [];
    for (const cssFile of cssFiles) {
      const lines = collectLinesMatching(cssByFile.get(cssFile), hostPattern);
      for (const line of lines) {
        hits.push(`${toDisplayPath(cssFile)}:${line}`);
      }
    }
    if (hits.length === 0) {
      violations.push(`[host] Missing host branch selector for "${hostType}" (data-codex-window-type).`);
    }
  }
}

function runAnimationChecks(cssFiles, cssByFile, violations) {
  const metricsPath = path.resolve(baselineSourcesRoot, "style-metrics.json");
  const keyframesPath = path.resolve(baselineSourcesRoot, "animation-keyframes-detailed.json");
  const bindingsPath = path.resolve(baselineSourcesRoot, "animation-timeline-bindings.json");
  const metrics = readJson(metricsPath, "style-metrics.json", violations);
  const baselineKeyframes = readJson(keyframesPath, "animation-keyframes-detailed.json", violations);
  const baselineBindings = readJson(bindingsPath, "animation-timeline-bindings.json", violations);

  if (baselineKeyframes === null || baselineBindings === null) {
    return;
  }

  const baselineKeyframeCount =
    metrics !== null && Number.isFinite(metrics.keyframes_count)
      ? Number(metrics.keyframes_count)
      : baselineKeyframes.length;
  const minimumLocalKeyframes = Math.max(3, Math.min(10, Math.ceil(baselineKeyframeCount * 0.15)));

  const localKeyframes = new Map();
  const localBindings = [];
  for (const cssFile of cssFiles) {
    const cssText = cssByFile.get(cssFile);
    const keyframes = collectKeyframesWithLine(cssText);
    for (const [keyframeName, line] of keyframes.entries()) {
      localKeyframes.set(keyframeName, {
        filePath: cssFile,
        line,
      });
    }

    const bindings = collectAnimationBindings(cssText);
    for (const shorthand of bindings.shorthand) {
      localBindings.push({
        filePath: cssFile,
        property: "animation",
        line: shorthand.line,
        value: shorthand.value,
      });
    }

    for (const [propertyName, declarations] of Object.entries(bindings.longhand)) {
      for (const declaration of declarations) {
        localBindings.push({
          filePath: cssFile,
          property: propertyName,
          line: declaration.line,
          value: declaration.value,
        });
      }
    }
  }

  if (localKeyframes.size < minimumLocalKeyframes) {
    violations.push(
      `[animation] Keyframes count too low: found ${localKeyframes.size}, expected at least ${minimumLocalKeyframes} (baseline keyframes: ${baselineKeyframeCount}).`,
    );
  }

  const referencedKeyframes = new Set();
  for (const binding of localBindings) {
    if (binding.property === "animation") {
      for (const keyframeName of localKeyframes.keys()) {
        if (new RegExp(`(^|\\s)${keyframeName}(\\s|$)`, "u").test(binding.value)) {
          referencedKeyframes.add(keyframeName);
        }
      }
      continue;
    }

    if (binding.property === "animation-name") {
      for (const keyframeName of localKeyframes.keys()) {
        if (new RegExp(`(^|\\s|,)${keyframeName}(\\s|,|$)`, "u").test(binding.value)) {
          referencedKeyframes.add(keyframeName);
        }
      }
    }
  }

  const unreferencedKeyframes = [...localKeyframes.keys()].filter((name) => !referencedKeyframes.has(name));
  if (unreferencedKeyframes.length > 0) {
    violations.push(
      `[animation] Keyframes declared but not bound by animation rules: ${unreferencedKeyframes.slice(0, 6).join(", ")}`,
    );
  }

  const baselineHasAnimationShorthand = baselineBindings.some((item) => typeof item.animation === "string" && item.animation.trim() !== "");
  const baselineHasDuration = baselineBindings.some(
    (item) => typeof item.animation_duration === "string" && item.animation_duration.trim() !== "",
  );
  const baselineHasTiming = baselineBindings.some(
    (item) => typeof item.animation_timing_function === "string" && item.animation_timing_function.trim() !== "",
  );
  const baselineHasIteration = baselineBindings.some(
    (item) => typeof item.animation_iteration_count === "string" && item.animation_iteration_count.trim() !== "",
  );

  if (baselineHasAnimationShorthand && !localBindings.some((binding) => binding.property === "animation")) {
    violations.push("[animation] Missing animation shorthand bindings (animation: ...).");
  }

  if (
    baselineHasDuration &&
    !localBindings.some(
      (binding) =>
        binding.property === "animation-duration" ||
        (binding.property === "animation" && hasDurationInShorthand(binding.value)),
    )
  ) {
    violations.push("[animation] Missing animation duration parameter (animation-duration or shorthand duration).");
  }

  if (
    baselineHasTiming &&
    !localBindings.some(
      (binding) =>
        binding.property === "animation-timing-function" ||
        (binding.property === "animation" && hasTimingFunctionInShorthand(binding.value)),
    )
  ) {
    violations.push("[animation] Missing animation timing function parameter.");
  }

  if (
    baselineHasIteration &&
    !localBindings.some(
      (binding) =>
        binding.property === "animation-iteration-count" ||
        (binding.property === "animation" && hasIterationCountInShorthand(binding.value)),
    )
  ) {
    violations.push("[animation] Missing animation iteration-count parameter.");
  }

  const reducedMotionExpected =
    metrics !== null && Number.isFinite(metrics.reduced_motion_query_count)
      ? Number(metrics.reduced_motion_query_count) > 0
      : true;
  if (reducedMotionExpected) {
    const hasReducedMotion = cssFiles.some((cssFile) =>
      /@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)/u.test(cssByFile.get(cssFile)),
    );
    if (!hasReducedMotion) {
      violations.push("[animation] Missing prefers-reduced-motion reduce branch.");
    }
  }
}

const allViolations = [];
const cssFiles = walkCssFiles(uiRoot);
const cssByFile = new Map(cssFiles.map((cssFile) => [cssFile, fs.readFileSync(cssFile, "utf8")]));

runTokenChecks(allViolations);
runHostChecks(cssFiles, cssByFile, allViolations);
runAnimationChecks(cssFiles, cssByFile, allViolations);

if (allViolations.length > 0) {
  console.error("[check:style-parity] Style parity check failed:");
  for (const violation of allViolations) {
    console.error(`- ${violation}`);
  }
  process.exit(1);
}

console.log(
  `[check:style-parity] Passed token/host/animation parity checks across ${cssFiles.length} CSS files.`,
);
