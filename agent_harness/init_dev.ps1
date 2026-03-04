#!/usr/bin/env pwsh

<#
Fill this in once for the project.

Goal: provide a single command that starts the dev server and exposes the URL/port for E2E checks.

Suggested contract:
- Start the server (foreground) OR start it and wait until healthy.
- Print the URL (e.g., http://localhost:3000).
#>

param(
  [string]$Host = "127.0.0.1",
  [int]$Port = 3000
)

Write-Error "TODO: implement init_dev.ps1 for this project."
exit 1