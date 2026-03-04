# M0 Execution Notes

## Scope lock

- Visual truth source is only `desktop/vendor/original-webview/*`.
- Behavior truth source is only `desktop/vendor/original-webview/assets/index-CjSNJoGs.js` + chunk imports.
- This phase does not implement UI. It freezes source-of-truth inputs for replication.

## Outputs

- `vendor-freeze.json`: top-level freeze summary and entry hashes.
- `vendor-manifest.sha256`: deterministic file-level content lock.
- `design-tokens.json` / `design-tokens.csv`: CSS custom-property inventory.
- `css-keyframes.csv` / `css-motion-rules.csv`: CSS motion inventory.
- `js-lottie-animations.csv`: animation metadata from `*_animation-*.js`.
- `routes-raw.json`: raw route/slug/import extraction from entry JS.
- `page-inventory.csv`: machine-extracted page inventory.
- `page-inventory-curated.csv`: manually calibrated page inventory for replication execution.
- `animation-parameters.csv`: curated key animation parameter table.

## Regeneration

```bash
pnpm -C desktop m0:extract
```

## Notes

- `page-inventory-curated.csv` and `animation-parameters.csv` are calibrated from static analysis evidence and are intended to drive implementation order.
- For future updates, rerun extraction first, then manually diff curated files.
