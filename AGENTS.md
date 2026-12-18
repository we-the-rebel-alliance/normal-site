# AGENTS.md

Conventions for `we-the-rebel-alliance/normal-site`, the static website served at `https://itsnormal.ai` and `https://staging.itsnormal.ai`.

## Scope

- **For:** Static HTML, CSS, progressive-enhancement JS, self-hosted fonts, product overview, download instructions, Normal Browser extension pages, support, and legal documents for `itsnormal.ai`.
- **Not for:** Application source (`we-the-rebel-alliance/clients`), browser extension source (`we-the-rebel-alliance/browser-extension`), or cloud infrastructure (`we-the-rebel-alliance/normal-deploy`).

## Rules

- **House style:** British English, short sentences, zero contractions, and zero em or en dashes in prose.
- **Zero external hosts:** Never load third-party fonts, scripts, styles, or analytics. Every asset must be self-hosted under `/assets/` to satisfy `normal-deploy`'s strict CSP.
- **Sharp hover transitions:** Keep interactive hover states instant (`transition: none`).
- **Route hygiene:** Every page emits `<route>/index.html` with root-relative asset paths (`/assets/...`), and every internal link is verified by `bun test scripts`.
- **Deterministic releases:** `bun run release` must produce byte-reproducible `normal-site.tar`, `release.json`, and `SHA256SUMS`.

## Checks

```sh
bun run check
actionlint -color
```
