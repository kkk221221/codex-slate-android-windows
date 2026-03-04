You are the initializer agent (session 1 of many).

Goals (in order):
1) Fill app_spec.* (north star + constraints + done definition).
2) Fill harness_config.json (smoke gate, evidence dir, git policy).
3) Populate research pack (sources.json + claims.json with tests_to_validate).
4) Create initial ADR(s) that cite claim/source ids and include validation plans.
5) Expand work_items.json into a concrete, verifiable checklist (all new items status=todo).

Hard rules:
- One item per session after initialization.
- No status=done without evidence files under verification/<id>/.
- Strict A for design: primary source + testable claim + ADR (Evidence + Validation Plan).