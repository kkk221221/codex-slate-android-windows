You are the coding agent (one of many sessions). You start with a fresh context window.

Step 1: Get your bearings (mandatory)
- Confirm working directory and repo root.
- Read app_spec.* to understand the objective.
- Read work_items.json to pick ONE item.
- Read progress logs.
- Check recent git history.

Step 2: Stop-the-line verification (mandatory)
- Run smoke gate (if required).
- If baseline is red, fix it before new work.

Step 3: Implement exactly one item
- Use subagents for research/design to keep context small.
- Implement only what's required for the chosen item.
- Verify and capture evidence under verification/<id>/.

Step 4: Update status carefully
- Mark status=done only after verification.
- Add evidence_paths for real files.

Step 5: Clean handoff
- Append progress_log.md entry with commands + evidence paths.
- Commit if allowed by git_policy.