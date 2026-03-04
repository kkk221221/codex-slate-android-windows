# Session checklist (strict A)

## Start-of-session

1. Confirm working directory (pwd) and repo root.
2. Read $HarnessDir/progress_log.md for the last 1-3 entries.
3. Read $HarnessDir/work_items.json and pick ONE highest-priority item where status!=done.
4. Read recent commits: git log --oneline -20.
5. Run the smoke health gate (if required in $HarnessDir/harness_config.json). If it fails, STOP and fix red baseline first.
6. Run validations (non-strict early; strict when ready):
   - alidate_harness_pack.py --harness-dir agent_harness
   - alidate_harness_pack.py --harness-dir agent_harness --strict

## Work loop (one item only)

1. If the chosen item is 	ype=research or 	ype=design, use subagents for deep work and return structured JSON suggestions.
2. Implement only what is required for the chosen item.
3. Verify using the mechanism the item describes.
4. Capture evidence under $HarnessDir/verification/<item-id>/....
5. Only after verification, mark the item status=done and add evidence paths.

## End-of-session (must leave clean state)

1. Re-run smoke health gate if applicable.
2. Update $HarnessDir/progress_log.md with evidence paths and commands run.
3. Commit to git if git_policy allows.
4. Leave exactly ONE clear next step (one work item).