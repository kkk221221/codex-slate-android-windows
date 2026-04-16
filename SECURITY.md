# Security Policy

## Supported branches

Security reports should target the default branch unless a maintainer has
published an active release branch policy.

## Reporting a vulnerability

Do not open a public issue for a suspected vulnerability. Report it privately to
the repository maintainers by the private channel listed on the GitHub
repository security page.

Include:

- Affected component: `core`, `desktop`, `android-tablet`, or build/release.
- Reproduction steps and expected impact.
- Whether credentials, local files, command execution, browser automation, or
  Android runtime isolation are involved.
- Any logs or screenshots with tokens, cookies, paths, and personal data
  redacted.

## Secret handling

Never commit API keys, OAuth tokens, signing certificates, keystore files,
session state, local runtime homes, generated root filesystems, or packaged app
artifacts. Use GitHub Actions secrets and local environment variables for
release credentials.

Before publishing a release, run a repository secret scan and inspect new binary
artifacts manually.
