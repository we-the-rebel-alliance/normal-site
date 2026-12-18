# normal-site

The public website for Normal at [itsnormal.ai](https://itsnormal.ai).

## Pages

- `/` : Normal product overview and quick links
- `/download` : Normal Web, Desktop, Console, and checksum verification
- `/browser` : Normal Browser Chromium MV3 extension guide and installation
- `/privacy/browser` : Normal Browser extension privacy policy and Chrome Web Store permission disclosures
- `/privacy` : Normal platform privacy policy
- `/terms` : Normal terms of service
- `/support` : Support, troubleshooting, and security disclosure
- `/llms.txt`, `/index.md`, `/sitemap.xml`, `/robots.txt`, `/.well-known/security.txt`, `/404.html`

## Commands

```sh
bun run build
bun test scripts
bun run release -- --tag v0.1.0 --repository we-the-rebel-alliance/normal-site --out release
```

## Architecture

- Zero runtime dependencies and zero external font or script hosts.
- Self-hosted Inter Variable and OpenMono fonts compliant with the strict `font-src 'self'` Content-Security-Policy enforced by `normal-deploy`.
- Normal Mercury dark and light colour tokens with instant hover transitions.
- Tagged releases publish a deterministic `normal-site.tar`, `release.json`, and `SHA256SUMS` consumed by `we-the-rebel-alliance/normal-deploy`.
