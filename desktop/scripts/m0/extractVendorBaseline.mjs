import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const repoRoot = path.resolve(__dirname, "../../..");
const vendorRoot = path.resolve(repoRoot, "desktop/vendor/original-webview");
const outputRoot = path.resolve(repoRoot, "baseline/m0");

const ENTRY_HTML = "index.html";
const ENTRY_CSS = "assets/index-CO3z67k0.css";
const ENTRY_CSS_PRETTY = "assets/index-CO3z67k0.pretty.css";
const ENTRY_JS = "assets/index-CjSNJoGs.js";

function toPosix(value) {
  return value.split(path.sep).join("/");
}

async function walkFiles(dir) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const absolutePath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await walkFiles(absolutePath)));
      continue;
    }
    if (entry.isFile()) {
      files.push(absolutePath);
    }
  }
  return files;
}

async function sha256File(filePath) {
  const buffer = await fs.readFile(filePath);
  return createHash("sha256").update(buffer).digest("hex");
}

function csvEscape(value) {
  if (value === null || typeof value === "undefined") {
    return "";
  }
  const text = String(value);
  if (/[",\n\r]/.test(text)) {
    return `"${text.replaceAll('"', '""')}"`;
  }
  return text;
}

function toCsv(rows, headers) {
  const allLines = [headers.join(",")];
  for (const row of rows) {
    allLines.push(headers.map((header) => csvEscape(row[header])).join(","));
  }
  return `${allLines.join("\n")}\n`;
}

function tokenCategory(name) {
  const lower = name.toLowerCase();
  if (
    lower.includes("color") ||
    lower.includes("black") ||
    lower.includes("white") ||
    lower.includes("gray") ||
    lower.includes("blue") ||
    lower.includes("green") ||
    lower.includes("orange") ||
    lower.includes("red") ||
    lower.includes("yellow") ||
    lower.includes("purple") ||
    lower.includes("background") ||
    lower.includes("foreground") ||
    lower.includes("accent") ||
    lower.includes("border") ||
    lower.includes("icon") ||
    lower.includes("vscode")
  ) {
    return "color";
  }
  if (
    lower.includes("font") ||
    lower.includes("text") ||
    lower.includes("leading") ||
    lower.includes("line-height") ||
    lower.includes("letter")
  ) {
    return "typography";
  }
  if (
    lower.includes("spacing") ||
    lower.includes("padding") ||
    lower.includes("margin") ||
    lower.includes("gap") ||
    lower.includes("radius") ||
    lower.includes("corner") ||
    lower.includes("shadow") ||
    lower.includes("z-") ||
    lower.includes("zindex") ||
    lower.includes("z-index") ||
    lower.includes("height") ||
    lower.includes("width")
  ) {
    return "layout";
  }
  if (
    lower.includes("duration") ||
    lower.includes("transition") ||
    lower.includes("motion") ||
    lower.includes("ease") ||
    lower.includes("cubic") ||
    lower.includes("animation") ||
    lower.includes("shimmer")
  ) {
    return "motion";
  }
  return "other";
}

function parseCss(cssContent) {
  const lines = cssContent.split(/\r?\n/);

  const tokens = [];
  const mediaQueries = new Set();
  const containerQueries = new Set();
  const keyframes = [];
  const motionRules = [];

  for (let i = 0; i < lines.length; i += 1) {
    const lineNo = i + 1;
    const line = lines[i];

    let tokenMatch;
    const tokenRegex = /--([A-Za-z0-9_-]+)\s*:\s*([^;}{]+);/g;
    tokenMatch = tokenRegex.exec(line);
    while (tokenMatch) {
      const name = `--${tokenMatch[1]}`;
      const value = tokenMatch[2].trim();
      tokens.push({
        name,
        value,
        line: lineNo,
        category: tokenCategory(name),
      });
      tokenMatch = tokenRegex.exec(line);
    }

    let mediaMatch;
    const mediaRegex = /@media\s*\(([^)]+)\)/g;
    mediaMatch = mediaRegex.exec(line);
    while (mediaMatch) {
      mediaQueries.add(mediaMatch[1].trim());
      mediaMatch = mediaRegex.exec(line);
    }

    let containerMatch;
    const containerRegex = /@container\s*\(([^)]+)\)/g;
    containerMatch = containerRegex.exec(line);
    while (containerMatch) {
      containerQueries.add(containerMatch[1].trim());
      containerMatch = containerRegex.exec(line);
    }

    const keyframeMatch = line.match(/@keyframes\s+([A-Za-z0-9_-]+)/);
    if (keyframeMatch) {
      keyframes.push({
        name: keyframeMatch[1],
        line: lineNo,
      });
    }

    if (line.includes("animation:") || line.includes("transition:")) {
      let selector = "";
      for (let j = i; j >= Math.max(0, i - 30); j -= 1) {
        const candidate = lines[j].trim();
        if (!candidate || candidate.startsWith("@")) {
          continue;
        }
        if (candidate.endsWith("{")) {
          selector = candidate.slice(0, -1).trim();
          break;
        }
      }
      if (line.includes("animation:")) {
        const animationValue = line.split("animation:")[1]?.split(";")[0]?.trim() ?? "";
        motionRules.push({
          line: lineNo,
          selector,
          type: "animation",
          value: animationValue,
        });
      }
      if (line.includes("transition:")) {
        const transitionValue = line.split("transition:")[1]?.split(";")[0]?.trim() ?? "";
        motionRules.push({
          line: lineNo,
          selector,
          type: "transition",
          value: transitionValue,
        });
      }
    }
  }

  return {
    tokens,
    mediaQueries: [...mediaQueries].sort((a, b) => a.localeCompare(b)),
    containerQueries: [...containerQueries].sort((a, b) => a.localeCompare(b)),
    keyframes,
    motionRules,
  };
}

function parseRoutes(jsContent) {
  const routeSet = new Set();
  const settingsSlugSet = new Set();
  const importSet = new Set();

  function normalizeRoute(candidate) {
    if (!candidate) return null;
    if (candidate.includes("?")) return null;
    if (candidate === "*") return null;
    if (candidate === ":itemId") return "/inbox/:itemId";
    if (candidate === "open-source-licenses") return "/settings/open-source-licenses";
    if (candidate.startsWith("/")) return candidate;
    return null;
  }

  let routeMatch;
  const routeRegex = /path:"([^"]+)"/g;
  routeMatch = routeRegex.exec(jsContent);
  while (routeMatch) {
    const normalized = normalizeRoute(routeMatch[1]);
    if (normalized) {
      routeSet.add(normalized);
    }
    routeMatch = routeRegex.exec(jsContent);
  }

  let slugMatch;
  const slugRegex = /slug:"([^"]+)"/g;
  slugMatch = slugRegex.exec(jsContent);
  while (slugMatch) {
    settingsSlugSet.add(slugMatch[1]);
    slugMatch = slugRegex.exec(jsContent);
  }

  let importMatch;
  const importRegex = /import\("\.\/([^"]+)"\)/g;
  importMatch = importRegex.exec(jsContent);
  while (importMatch) {
    importSet.add(importMatch[1]);
    importMatch = importRegex.exec(jsContent);
  }

  return {
    routes: [...routeSet].sort((a, b) => a.localeCompare(b)),
    settingsSlugs: [...settingsSlugSet].sort((a, b) => a.localeCompare(b)),
    dynamicImports: [...importSet].sort((a, b) => a.localeCompare(b)),
  };
}

function inferPageId(route) {
  const normalized = route
    .replaceAll(":", "")
    .replaceAll("*", "star")
    .replaceAll("/", "_")
    .replace(/^_+|_+$/g, "")
    .replace(/[^a-zA-Z0-9_]+/g, "_");
  return normalized ? normalized.toLowerCase() : "root";
}

function inferCategory(route) {
  if (route.startsWith("/settings")) return "settings";
  if (route.startsWith("/local") || route.startsWith("/remote")) return "session";
  if (route.startsWith("/hotkey-window")) return "hotkey";
  if (route.startsWith("/worktree")) return "worktree";
  if (route.startsWith("/connector")) return "integration";
  if (route.startsWith("/inbox")) return "inbox";
  if (route.startsWith("/welcome") || route.startsWith("/first-run") || route.startsWith("/login")) {
    return "onboarding";
  }
  return "other";
}

function inferPageName(route) {
  const map = {
    "/": "root-shell",
    "/announcement": "announcement",
    "/connector/oauth_callback": "connector-oauth-callback",
    "/debug": "debug",
    "/diff": "diff",
    "/file-preview": "file-preview",
    "/first-run": "first-run",
    "/hotkey-window": "hotkey-window",
    "/hotkey-window/thread/:conversationId": "hotkey-thread",
    "/inbox": "inbox",
    "/inbox/:itemId": "inbox-item",
    "/local/:conversationId": "local-thread",
    "/login": "login",
    "/plan-summary": "plan-summary",
    "/remote/:taskId": "remote-thread",
    "/select-workspace": "select-workspace",
    "/settings": "settings-shell",
    "/settings/agent": "settings-agent",
    "/settings/data-controls": "settings-data-controls",
    "/settings/general-settings": "settings-general",
    "/settings/git-settings": "settings-git",
    "/settings/local-environments": "settings-local-environments",
    "/settings/mcp-settings": "settings-mcp",
    "/settings/open-source-licenses": "settings-open-source-licenses",
    "/settings/personalization": "settings-personalization",
    "/settings/remote-connections": "settings-remote-connections",
    "/settings/skills-settings": "settings-skills",
    "/settings/usage": "settings-usage",
    "/settings/worktrees": "settings-worktrees",
    "/settings/:section/*": "settings-section-router",
    "/skills": "skills-and-apps",
    "/thread-overlay/:conversationId": "thread-overlay",
    "/welcome": "welcome",
    "/worktree-init-v2/:pendingWorktreeId": "worktree-init-v2",
  };
  return map[route] ?? inferPageId(route);
}

function parseLottieMetadata(filePath, content) {
  const name = content.match(/"nm":"([^"]+)"/)?.[1] ?? path.basename(filePath);
  const frRaw = content.match(/"fr":([0-9.]+)/)?.[1];
  const ipRaw = content.match(/"ip":([0-9.]+)/)?.[1];
  const opRaw = content.match(/"op":([0-9.]+)/)?.[1];
  const fr = frRaw ? Number(frRaw) : null;
  const ip = ipRaw ? Number(ipRaw) : null;
  const op = opRaw ? Number(opRaw) : null;

  let durationSec = null;
  if (fr && ip !== null && op !== null && Number.isFinite(fr) && fr > 0) {
    durationSec = (op - ip) / fr;
  }

  const layerIpValues = new Set();
  const ipRegex = /"ip":([0-9.]+)/g;
  let ipMatch = ipRegex.exec(content);
  while (ipMatch) {
    const value = Number(ipMatch[1]);
    if (Number.isFinite(value)) {
      layerIpValues.add(value);
    }
    ipMatch = ipRegex.exec(content);
  }
  const phaseStarts = [...layerIpValues].sort((a, b) => a - b).slice(0, 20);
  const easingCurveCount = (content.match(/"i":\{"x":/g) ?? []).length;

  return {
    file: toPosix(path.relative(repoRoot, filePath)),
    animation_name: name,
    fr,
    ip,
    op,
    duration_sec: durationSec === null ? "" : durationSec.toFixed(3),
    easing_curve_count: easingCurveCount,
    phase_starts: phaseStarts.join("|"),
  };
}

async function ensureDir(dirPath) {
  await fs.mkdir(dirPath, { recursive: true });
}

async function main() {
  const vendorExists = await fs
    .access(vendorRoot)
    .then(() => true)
    .catch(() => false);

  if (!vendorExists) {
    throw new Error(`Vendor directory not found: ${vendorRoot}`);
  }

  await ensureDir(outputRoot);

  const absoluteFiles = (await walkFiles(vendorRoot)).sort((a, b) => {
    const relA = toPosix(path.relative(vendorRoot, a));
    const relB = toPosix(path.relative(vendorRoot, b));
    return relA.localeCompare(relB);
  });

  const manifestRows = [];
  const extensionCounts = new Map();
  for (const absolutePath of absoluteFiles) {
    const relativePath = toPosix(path.relative(vendorRoot, absolutePath));
    const hash = await sha256File(absolutePath);
    manifestRows.push({ relativePath, hash });
    const ext = path.extname(relativePath).toLowerCase() || "(no-ext)";
    extensionCounts.set(ext, (extensionCounts.get(ext) ?? 0) + 1);
  }

  const entryHashes = {};
  for (const relativePath of [ENTRY_HTML, ENTRY_CSS, ENTRY_JS]) {
    const absolutePath = path.join(vendorRoot, relativePath);
    const exists = await fs
      .access(absolutePath)
      .then(() => true)
      .catch(() => false);
    entryHashes[relativePath] = exists ? await sha256File(absolutePath) : "";
  }

  const freezePayload = {
    generatedAt: new Date().toISOString(),
    vendorRoot: toPosix(path.relative(repoRoot, vendorRoot)),
    fileCount: absoluteFiles.length,
    extensionCounts: Object.fromEntries([...extensionCounts.entries()].sort((a, b) => a[0].localeCompare(b[0]))),
    entryHashes,
    notes: [
      "M0 freeze generated from vendor/original-webview.",
      "Use vendor-manifest.sha256 for deterministic content lock.",
      "Design/route/motion extraction is static analysis over minified assets.",
    ],
  };

  const manifestLockPath = path.resolve(repoRoot, "desktop/vendor/manifest.lock.json");
  const manifestLockExists = await fs
    .access(manifestLockPath)
    .then(() => true)
    .catch(() => false);
  if (manifestLockExists) {
    const manifestLockHash = await sha256File(manifestLockPath);
    freezePayload.vendorManifestLock = {
      path: toPosix(path.relative(repoRoot, manifestLockPath)),
      sha256: manifestLockHash,
    };
  }

  await fs.writeFile(
    path.join(outputRoot, "vendor-freeze.json"),
    `${JSON.stringify(freezePayload, null, 2)}\n`,
    "utf8",
  );

  const manifestLines = manifestRows.map((row) => `${row.hash}  ${row.relativePath}`);
  await fs.writeFile(
    path.join(outputRoot, "vendor-manifest.sha256"),
    `${manifestLines.join("\n")}\n`,
    "utf8",
  );

  const cssPathPretty = path.join(vendorRoot, ENTRY_CSS_PRETTY);
  const cssPathMin = path.join(vendorRoot, ENTRY_CSS);
  const cssPath = await fs
    .access(cssPathPretty)
    .then(() => cssPathPretty)
    .catch(() => cssPathMin);
  const cssContent = await fs.readFile(cssPath, "utf8");
  const parsedCss = parseCss(cssContent);

  const tokenByName = new Map();
  for (const token of parsedCss.tokens) {
    const current = tokenByName.get(token.name);
    if (!current) {
      tokenByName.set(token.name, { ...token, values: new Set([token.value]) });
      continue;
    }
    current.values.add(token.value);
  }
  const tokenRows = [...tokenByName.values()]
    .map((item) => ({
      name: item.name,
      category: item.category,
      first_value: item.value,
      unique_values: [...item.values].join(" | "),
      first_seen_line: item.line,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const tokenSummary = {
    source: toPosix(path.relative(repoRoot, cssPath)),
    tokenCountRaw: parsedCss.tokens.length,
    tokenCountUnique: tokenRows.length,
    categoryCounts: tokenRows.reduce((acc, token) => {
      acc[token.category] = (acc[token.category] ?? 0) + 1;
      return acc;
    }, {}),
    mediaQueries: parsedCss.mediaQueries,
    containerQueries: parsedCss.containerQueries,
  };

  await fs.writeFile(
    path.join(outputRoot, "design-tokens.json"),
    `${JSON.stringify({ summary: tokenSummary, tokens: tokenRows }, null, 2)}\n`,
    "utf8",
  );

  await fs.writeFile(
    path.join(outputRoot, "design-tokens.csv"),
    toCsv(tokenRows, ["name", "category", "first_value", "unique_values", "first_seen_line"]),
    "utf8",
  );

  await fs.writeFile(
    path.join(outputRoot, "css-keyframes.csv"),
    toCsv(parsedCss.keyframes, ["name", "line"]),
    "utf8",
  );

  await fs.writeFile(
    path.join(outputRoot, "css-motion-rules.csv"),
    toCsv(parsedCss.motionRules, ["line", "selector", "type", "value"]),
    "utf8",
  );

  const entryJsPath = path.join(vendorRoot, ENTRY_JS);
  const entryJsContent = await fs.readFile(entryJsPath, "utf8");
  const routeInfo = parseRoutes(entryJsContent);

  await fs.writeFile(
    path.join(outputRoot, "routes-raw.json"),
    `${JSON.stringify(routeInfo, null, 2)}\n`,
    "utf8",
  );

  const pageRows = routeInfo.routes.map((route) => ({
    page_id: inferPageId(route),
    page_name: inferPageName(route),
    route,
    category: inferCategory(route),
    source: toPosix(path.relative(repoRoot, entryJsPath)),
    evidence: `path:"${route}"`,
    confidence: "0.90",
  }));

  for (const slug of routeInfo.settingsSlugs) {
    const route = `/settings/${slug}`;
    if (pageRows.some((row) => row.route === route)) {
      continue;
    }
    pageRows.push({
      page_id: `settings_${inferPageId(slug)}`,
      page_name: `settings-${slug}`,
      route,
      category: "settings",
      source: toPosix(path.relative(repoRoot, entryJsPath)),
      evidence: `slug:"${slug}"`,
      confidence: "0.70",
    });
  }

  pageRows.sort((a, b) => a.route.localeCompare(b.route));
  await fs.writeFile(
    path.join(outputRoot, "page-inventory.csv"),
    toCsv(pageRows, ["page_id", "page_name", "route", "category", "source", "evidence", "confidence"]),
    "utf8",
  );

  const assetsDir = path.join(vendorRoot, "assets");
  const assetFiles = await fs.readdir(assetsDir);
  const lottieFiles = assetFiles
    .filter((name) => /_animation-.*\.js$/i.test(name))
    .map((name) => path.join(assetsDir, name))
    .sort((a, b) => a.localeCompare(b));

  const lottieRows = [];
  for (const absolutePath of lottieFiles) {
    const content = await fs.readFile(absolutePath, "utf8");
    lottieRows.push(parseLottieMetadata(absolutePath, content));
  }

  await fs.writeFile(
    path.join(outputRoot, "js-lottie-animations.csv"),
    toCsv(lottieRows, [
      "file",
      "animation_name",
      "fr",
      "ip",
      "op",
      "duration_sec",
      "easing_curve_count",
      "phase_starts",
    ]),
    "utf8",
  );

  const summaryMd = [
    "# M0 Vendor Freeze",
    "",
    `- Generated at: ${freezePayload.generatedAt}`,
    `- Vendor root: \`${freezePayload.vendorRoot}\``,
    `- Total files: ${freezePayload.fileCount}`,
    "",
    "## Entry hashes",
    "",
    ...Object.entries(entryHashes).map(([name, hash]) => `- \`${name}\`: \`${hash}\``),
    "",
    "## Outputs",
    "",
    "- `vendor-freeze.json`: frozen summary metadata.",
    "- `vendor-manifest.sha256`: full file-level content lock.",
    "- `design-tokens.json` / `design-tokens.csv`: extracted token inventory.",
    "- `css-keyframes.csv` / `css-motion-rules.csv`: keyframe and motion rule inventory.",
    "- `routes-raw.json` / `page-inventory.csv`: route and page inventory extracted from entry JS.",
    "- `js-lottie-animations.csv`: motion metadata from `*_animation-*.js` assets.",
    "",
    "## Regenerate",
    "",
    "```bash",
    "pnpm -C desktop m0:extract",
    "```",
    "",
  ];
  await fs.writeFile(path.join(outputRoot, "README.md"), summaryMd.join("\n"), "utf8");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
