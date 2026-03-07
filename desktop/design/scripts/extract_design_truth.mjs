/* global console */
import fs from "node:fs";
import path from "node:path";

const DESIGN_FILE = path.resolve("desktop/design/prototype.pen");
const OUT_DIR = path.resolve("desktop/design/m0");
const OUT_ROOTS_DIR = path.join(OUT_DIR, "roots");

const ROOT_IDS = [
  "P8dIt",
  "BK5vn",
  "y0EdY",
  "yr6IZ",
  "Fiuv5",
  "Hfxmr",
  "smR01",
  "bcQGi",
  "BZCWs",
  "NLB0s",
  "CJSw3",
  "Y1wrM",
  "MygLx",
  "PFG5u",
  "06ADX",
];

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function isObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function normPadding(padding) {
  if (!Array.isArray(padding)) return null;
  if (padding.length === 2) {
    const [t, r] = padding;
    return [t, r, t, r];
  }
  if (padding.length === 4) return padding.slice(0, 4);
  return null;
}

function fmt(v) {
  if (typeof v === "undefined") return "";
  if (v === null) return "";
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  if (typeof v === "string") return v;
  if (Array.isArray(v)) return JSON.stringify(v);
  if (isObject(v)) return JSON.stringify(v);
  return String(v);
}

function csvEscape(value) {
  const s = String(value ?? "");
  if (/[",\n\r]/.test(s)) {
    return `"${s.replaceAll("\"", "\"\"")}"`;
  }
  return s;
}

function toCsv(rows, header) {
  const lines = [];
  lines.push(header.map(csvEscape).join(","));
  for (const row of rows) {
    lines.push(header.map((k) => csvEscape(row[k] ?? "")).join(","));
  }
  return lines.join("\n") + "\n";
}

function walk(node, parents, out) {
  const id = node?.id ?? "";
  const name = node?.name ?? "";
  const type = node?.type ?? "";
  const stroke = isObject(node.stroke) ? node.stroke : null;

  const pad = normPadding(node.padding);
  const entry = {
    path: [...parents, id].filter(Boolean).join("/"),
    id,
    name,
    type,
    depth: parents.length,
    x: fmt(node.x),
    y: fmt(node.y),
    width: fmt(node.width),
    height: fmt(node.height),
    clip: fmt(node.clip),
    layout: fmt(node.layout),
    gap: fmt(node.gap),
    alignItems: fmt(node.alignItems),
    justifyContent: fmt(node.justifyContent),
    padding: pad ? JSON.stringify(pad) : "",
    paddingTop: pad ? String(pad[0]) : "",
    paddingRight: pad ? String(pad[1]) : "",
    paddingBottom: pad ? String(pad[2]) : "",
    paddingLeft: pad ? String(pad[3]) : "",
    cornerRadius: fmt(node.cornerRadius),
    fill: fmt(node.fill),
    strokeThickness: stroke ? fmt(stroke.thickness) : "",
    strokeFill: stroke ? fmt(stroke.fill) : "",
    fontFamily: fmt(node.fontFamily),
    fontSize: fmt(node.fontSize),
    fontWeight: fmt(node.fontWeight),
    textFill: fmt(node.fill && node.type === "text" ? node.fill : node.textColor),
    content: fmt(node.content),
    iconFontFamily: fmt(node.iconFontFamily),
    iconFontName: fmt(node.iconFontName),
  };

  out.push(entry);

  const children = Array.isArray(node.children) ? node.children : [];
  for (const child of children) {
    walk(child, [...parents, id].filter(Boolean), out);
  }
}

function addToken(set, value) {
  if (typeof value === "undefined" || value === null) return;
  if (typeof value === "string" && value.length === 0) return;
  set.add(String(value));
}

function computeTokens(rows) {
  const tokens = {
    fill: new Set(),
    strokeFill: new Set(),
    strokeThickness: new Set(),
    cornerRadius: new Set(),
    gap: new Set(),
    padding: new Set(),
    fontFamily: new Set(),
    fontSize: new Set(),
    fontWeight: new Set(),
    iconFontFamily: new Set(),
    iconFontName: new Set(),
    width: new Set(),
    height: new Set(),
  };

  for (const r of rows) {
    addToken(tokens.fill, r.fill);
    addToken(tokens.strokeFill, r.strokeFill);
    addToken(tokens.strokeThickness, r.strokeThickness);
    addToken(tokens.cornerRadius, r.cornerRadius);
    addToken(tokens.gap, r.gap);
    addToken(tokens.padding, r.padding);
    addToken(tokens.fontFamily, r.fontFamily);
    addToken(tokens.fontSize, r.fontSize);
    addToken(tokens.fontWeight, r.fontWeight);
    addToken(tokens.iconFontFamily, r.iconFontFamily);
    addToken(tokens.iconFontName, r.iconFontName);
    addToken(tokens.width, r.width);
    addToken(tokens.height, r.height);
  }

  return Object.fromEntries(
    Object.entries(tokens).map(([k, v]) => [k, [...v].sort()]),
  );
}

function countBy(rows, key) {
  const map = new Map();
  for (const r of rows) {
    const v = r[key] || "";
    map.set(v, (map.get(v) ?? 0) + 1);
  }
  return [...map.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ key: k, count: v }));
}

function renderSummary(rootId, rootName, rows, tokens) {
  const byType = countBy(rows, "type");
  const byFillTop = countBy(rows.filter((r) => r.fill), "fill").slice(0, 30);
  const byIcon = countBy(rows.filter((r) => r.iconFontName), "iconFontName").slice(0, 60);

  const lines = [];
  lines.push(`# Design Truth: ${rootId}${rootName ? ` (${rootName})` : ""}`);
  lines.push("");
  lines.push(`- source: \`desktop/design/prototype.pen\``);
  lines.push(`- extractedAt: \`${new Date().toISOString()}\``);
  lines.push(`- nodeCount: \`${rows.length}\``);
  lines.push("");
  lines.push("## Counts");
  lines.push("");
  for (const item of byType) {
    lines.push(`- ${item.key || "(empty)"}: ${item.count}`);
  }
  lines.push("");
  lines.push("## Tokens (Unique Values)");
  lines.push("");
  lines.push("### Colors");
  lines.push("");
  lines.push(`- fills: ${tokens.fill.length}`);
  lines.push(`- strokes: ${tokens.strokeFill.length}`);
  lines.push("");
  lines.push("### Typography");
  lines.push("");
  lines.push(`- fontFamily: ${tokens.fontFamily.length}`);
  lines.push(`- fontSize: ${tokens.fontSize.length}`);
  lines.push(`- fontWeight: ${tokens.fontWeight.length}`);
  lines.push("");
  lines.push("### Layout");
  lines.push("");
  lines.push(`- cornerRadius: ${tokens.cornerRadius.length}`);
  lines.push(`- gap: ${tokens.gap.length}`);
  lines.push(`- padding: ${tokens.padding.length}`);
  lines.push("");
  lines.push("## Top Fills (by usage)");
  lines.push("");
  for (const item of byFillTop) {
    lines.push(`- ${item.key}: ${item.count}`);
  }
  lines.push("");
  lines.push("## Icon Usage (iconFontName)");
  lines.push("");
  for (const item of byIcon) {
    lines.push(`- ${item.key}: ${item.count}`);
  }
  lines.push("");
  lines.push("## Notes On Interaction Tokens");
  lines.push("");
  lines.push("- The .pen format does not encode hover/active animation curves directly; interaction states appear as separate frames/variants (for example selected rows vs normal rows).");
  lines.push("- Use the per-node CSV inventory for exact per-control geometry and colors.");
  lines.push("");
  return lines.join("\n") + "\n";
}

function renderCatalog(rootId, rootName, rows, tokens) {
  const frames = rows.filter((r) => r.type === "frame");
  const texts = rows.filter((r) => r.type === "text");
  const icons = rows.filter((r) => r.type === "icon_font");
  const rects = rows.filter((r) => r.type === "rectangle");

  const md = [];
  md.push(`# Catalog: ${rootId}${rootName ? ` (${rootName})` : ""}`);
  md.push("");
  md.push(`This catalog is exhaustive for the subtree rooted at \`${rootId}\` (all descendants).`);
  md.push("");
  md.push(`- nodeCount: \`${rows.length}\``);
  md.push(`- frameCount: \`${frames.length}\``);
  md.push(`- textCount: \`${texts.length}\``);
  md.push(`- iconCount: \`${icons.length}\``);
  md.push(`- rectangleCount: \`${rects.length}\``);
  md.push("");

  md.push("## Tokens Snapshot");
  md.push("");
  md.push(`- fills(${tokens.fill.length}): ${tokens.fill.join(", ")}`);
  md.push(`- strokes(${tokens.strokeFill.length}): ${tokens.strokeFill.join(", ")}`);
  md.push(`- cornerRadius(${tokens.cornerRadius.length}): ${tokens.cornerRadius.join(", ")}`);
  md.push(`- fontSize(${tokens.fontSize.length}): ${tokens.fontSize.join(", ")}`);
  md.push(`- fontWeight(${tokens.fontWeight.length}): ${tokens.fontWeight.join(", ")}`);
  md.push("");

  function table(header, bodyRows) {
    md.push(`| ${header.join(" | ")} |`);
    md.push(`| ${header.map(() => "---").join(" | ")} |`);
    for (const r of bodyRows) {
      md.push(`| ${header.map((k) => String(r[k] ?? "").replaceAll("\n", "\\n")).join(" | ")} |`);
    }
    md.push("");
  }

  md.push("## Frames");
  md.push("");
  table(
    ["path", "id", "name", "width", "height", "fill", "strokeFill", "strokeThickness", "cornerRadius", "padding", "gap", "layout", "alignItems", "justifyContent", "clip"],
    frames.map((r) => ({
      path: r.path,
      id: r.id,
      name: r.name,
      width: r.width,
      height: r.height,
      fill: r.fill,
      strokeFill: r.strokeFill,
      strokeThickness: r.strokeThickness,
      cornerRadius: r.cornerRadius,
      padding: r.padding,
      gap: r.gap,
      layout: r.layout,
      alignItems: r.alignItems,
      justifyContent: r.justifyContent,
      clip: r.clip,
    })),
  );

  md.push("## Text Nodes");
  md.push("");
  table(
    ["path", "id", "name", "content", "fill", "fontFamily", "fontSize", "fontWeight"],
    texts.map((r) => ({
      path: r.path,
      id: r.id,
      name: r.name,
      content: r.content,
      fill: r.fill,
      fontFamily: r.fontFamily,
      fontSize: r.fontSize,
      fontWeight: r.fontWeight,
    })),
  );

  md.push("## Icon Nodes (icon_font)");
  md.push("");
  table(
    ["path", "id", "name", "iconFontFamily", "iconFontName", "fill", "width", "height"],
    icons.map((r) => ({
      path: r.path,
      id: r.id,
      name: r.name,
      iconFontFamily: r.iconFontFamily,
      iconFontName: r.iconFontName,
      fill: r.fill,
      width: r.width,
      height: r.height,
    })),
  );

  if (rects.length) {
    md.push("## Rectangles");
    md.push("");
    table(
      ["path", "id", "name", "fill", "width", "height"],
      rects.map((r) => ({
        path: r.path,
        id: r.id,
        name: r.name,
        fill: r.fill,
        width: r.width,
        height: r.height,
      })),
    );
  }

  return md.join("\n") + "\n";
}

function main() {
  const doc = JSON.parse(fs.readFileSync(DESIGN_FILE, "utf8"));
  const map = new Map();

  function index(node) {
    if (node?.id) map.set(node.id, node);
    const children = Array.isArray(node?.children) ? node.children : [];
    for (const child of children) index(child);
  }
  for (const top of doc.children ?? []) index(top);

  ensureDir(OUT_ROOTS_DIR);

  const globalRows = [];
  const rootMeta = [];

  for (const rootId of ROOT_IDS) {
    const root = map.get(rootId);
    if (!root) {
      rootMeta.push({ rootId, found: "no", name: "", nodeCount: "0" });
      continue;
    }
    const rows = [];
    walk(root, [], rows);
    const tokens = computeTokens(rows);

    const rootName = root.name ?? "";
    rootMeta.push({ rootId, found: "yes", name: rootName, nodeCount: String(rows.length) });
    globalRows.push(...rows.map((r) => ({ ...r, rootId })));

    fs.writeFileSync(path.join(OUT_ROOTS_DIR, `${rootId}.tokens.json`), JSON.stringify(tokens, null, 2) + "\n", "utf8");
    fs.writeFileSync(path.join(OUT_ROOTS_DIR, `${rootId}.summary.md`), renderSummary(rootId, rootName, rows, tokens), "utf8");
    fs.writeFileSync(path.join(OUT_ROOTS_DIR, `${rootId}.catalog.md`), renderCatalog(rootId, rootName, rows, tokens), "utf8");

    const header = Object.keys(rows[0] ?? {});
    fs.writeFileSync(path.join(OUT_ROOTS_DIR, `${rootId}.nodes.csv`), toCsv(rows, header), "utf8");
  }

  // Global tokens across all selected roots.
  const globalTokens = computeTokens(globalRows);
  fs.writeFileSync(path.join(OUT_DIR, "design-tokens.json"), JSON.stringify(globalTokens, null, 2) + "\n", "utf8");

  const rootHeader = ["rootId", "found", "name", "nodeCount"];
  fs.writeFileSync(path.join(OUT_DIR, "root-index.csv"), toCsv(rootMeta, rootHeader), "utf8");

  const globalHeader = Object.keys(globalRows[0] ?? { rootId: "", path: "" });
  if (globalRows.length > 0) {
    fs.writeFileSync(path.join(OUT_DIR, "all-selected.nodes.csv"), toCsv(globalRows, globalHeader), "utf8");
  }

  console.log(`Wrote: ${OUT_DIR}`);
}

main();
