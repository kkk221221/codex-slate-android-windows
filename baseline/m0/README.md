# M0 Vendor Freeze

- Generated at: 2026-03-03T08:14:35.126Z
- Vendor root: `desktop/vendor/original-webview`
- Total files: 523

## Entry hashes

- `index.html`: `d6c0d96be6008a234398966ac5bcfc0d76bf02aee743844d8333493840238889`
- `assets/index-CO3z67k0.css`: `4eafd87f2ed89e0b7eda5a37e4162df6dc39e27214478451b2e13c508f8dec99`
- `assets/index-CjSNJoGs.js`: `c5b3f02c92ca4b49f47eb57839e3fcef3c3d249e1638757683f92092691c40d3`

## Outputs

- `vendor-freeze.json`: frozen summary metadata.
- `vendor-manifest.sha256`: full file-level content lock.
- `design-tokens.json` / `design-tokens.csv`: extracted token inventory.
- `css-keyframes.csv` / `css-motion-rules.csv`: keyframe and motion rule inventory.
- `routes-raw.json` / `page-inventory.csv`: route and page inventory extracted from entry JS.
- `js-lottie-animations.csv`: motion metadata from `*_animation-*.js` assets.

## Regenerate

```bash
pnpm -C desktop m0:extract
```
