import process from "node:process";

function parsePlatformArg(argv) {
  for (const arg of argv) {
    if (arg.startsWith("--platform=")) {
      const platform = arg.slice("--platform=".length).trim();
      if (platform) {
        return platform;
      }
    }
  }
  return process.platform;
}

function hasValue(name) {
  const value = process.env[name];
  return typeof value === "string" && value.trim().length > 0;
}

function requireAll(names, violations, context) {
  const missing = names.filter((name) => !hasValue(name));
  if (missing.length > 0) {
    violations.push(`[${context}] missing ${missing.join(", ")}`);
  }
}

function requireAny(groups, violations, context) {
  const hasAny = groups.some((group) => group.every((name) => hasValue(name)));
  if (!hasAny) {
    const expected = groups.map((group) => group.join("+")).join(" OR ");
    violations.push(`[${context}] expected one of: ${expected}`);
  }
}

function main() {
  const targetPlatform = parsePlatformArg(process.argv.slice(2));
  const requireSigning = process.env.CODEX_REQUIRE_SIGNING === "1";

  if (!requireSigning) {
    console.log(
      `[check:release-env] CODEX_REQUIRE_SIGNING != 1; skip blocking signing checks for ${targetPlatform}.`,
    );
    return;
  }

  const violations = [];

  if (targetPlatform === "win32") {
    requireAny(
      [
        ["WIN_CSC_LINK", "WIN_CSC_KEY_PASSWORD"],
        ["CSC_LINK", "CSC_KEY_PASSWORD"],
      ],
      violations,
      "windows signing",
    );
  } else if (targetPlatform === "darwin") {
    requireAny(
      [
        ["APPLE_ID", "APPLE_APP_SPECIFIC_PASSWORD", "APPLE_TEAM_ID"],
        ["APPLE_API_KEY", "APPLE_API_KEY_ID", "APPLE_API_ISSUER"],
      ],
      violations,
      "apple notarization auth",
    );
    requireAny(
      [
        ["CSC_LINK", "CSC_KEY_PASSWORD"],
        ["APPLE_CSC_LINK", "APPLE_CSC_KEY_PASSWORD"],
      ],
      violations,
      "mac signing certificate",
    );
  } else if (targetPlatform === "linux") {
    console.log("[check:release-env] Linux build does not require signing secrets by default.");
  } else {
    violations.push(`[global] unsupported platform value: ${targetPlatform}`);
  }

  if (hasValue("CODEX_RELEASE_PUBLISH")) {
    requireAll(["GH_TOKEN"], violations, "release publish");
  }

  if (violations.length > 0) {
    console.error("[check:release-env] Release signing configuration check failed:");
    for (const violation of violations) {
      console.error(`- ${violation}`);
    }
    process.exit(1);
  }

  console.log(`[check:release-env] Signing preflight passed for ${targetPlatform}.`);
}

main();
