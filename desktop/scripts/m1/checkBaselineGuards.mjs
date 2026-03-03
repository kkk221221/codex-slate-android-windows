import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import {
  parseSnapshotMatrixCsv,
  resolveSnapshotFilePath,
} from "../visual/snapshotMatrix.mjs";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const desktopRoot = path.resolve(currentDir, "../..");
const repoRoot = path.resolve(desktopRoot, "..");

const requiredBaselineArtifacts = [
  "baseline/analysis/style-system.md",
  "baseline/analysis/style-preservation-constraints.md",
  "baseline/analysis/10-settings-domain-ui-spec.md",
  "baseline/analysis/12-state-consistency-spec.md",
  "baseline/analysis/14-visual-regression-baseline.md",
  "baseline/visual-regression/snapshot-matrix.csv",
];

const requiredM1SkeletonFiles = [
  "desktop/src/renderer/src/state/runtime/sessionRuntimeTypes.ts",
  "desktop/src/renderer/src/state/runtime/sessionRuntimeReducer.ts",
  "desktop/src/renderer/src/state/runtime/sessionRuntimeStore.tsx",
  "desktop/src/renderer/src/state/session/sessionModel.ts",
  "desktop/src/renderer/src/state/session/useApprovalLifecycle.ts",
  "desktop/src/renderer/src/state/session/useSessionController.ts",
  "desktop/src/renderer/src/state/session/useSessionRuntimeOrchestrator.ts",
  "desktop/src/renderer/src/state/session/useThreadLifecycle.ts",
  "desktop/src/renderer/src/state/session/useTurnLifecycle.ts",
];

function findMissing(paths, baseDir) {
  return paths.filter((relativePath) => {
    const absolutePath = path.resolve(baseDir, relativePath);
    return !fs.existsSync(absolutePath);
  });
}

function reportMissing(title, paths) {
  if (paths.length === 0) {
    return;
  }
  console.error(`[check:m1] Missing ${title}:`);
  for (const item of paths) {
    console.error(`- ${item}`);
  }
}

const missingBaselineArtifacts = findMissing(requiredBaselineArtifacts, repoRoot);
const missingM1SkeletonFiles = findMissing(requiredM1SkeletonFiles, repoRoot);

reportMissing("baseline artifacts", missingBaselineArtifacts);
reportMissing("M1 skeleton files", missingM1SkeletonFiles);

const matrixPath = path.resolve(repoRoot, "baseline/visual-regression/snapshot-matrix.csv");
const matrixText = fs.readFileSync(matrixPath, "utf8");
const matrixRows = parseSnapshotMatrixCsv(matrixText);
const approvedRows = matrixRows.filter((row) => row.status === "approved");
const missingApprovedSnapshots = approvedRows
  .map((row) => ({
    row,
    absolutePath: resolveSnapshotFilePath(path.resolve(repoRoot, "baseline/visual-regression"), row.snapshotPath),
  }))
  .filter((entry) => !fs.existsSync(entry.absolutePath));

if (approvedRows.length === 0) {
  console.error("[check:m1] Baseline visual regression matrix has zero approved rows.");
}
if (missingApprovedSnapshots.length > 0) {
  console.error("[check:m1] Missing approved baseline snapshots:");
  for (const entry of missingApprovedSnapshots.slice(0, 10)) {
    console.error(`- ${entry.row.snapshotPath}`);
  }
}

if (
  missingBaselineArtifacts.length > 0 ||
  missingM1SkeletonFiles.length > 0 ||
  approvedRows.length === 0 ||
  missingApprovedSnapshots.length > 0
) {
  process.exit(1);
}

console.log("[check:m1] Baseline artifacts, M1 scaffold files, and approved visual snapshots are present.");
