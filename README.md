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

## Optional release guides

The offline compiler takes an explicit profile and a set of producer files. The default site build and public release job have no access to these files. Keep non-public inputs and previews outside this repository. Run the compiler in the consuming environment.

~~~sh
bun run scripts/guides.ts PROFILE.json INPUTS NEW_OUTPUT
bun run scripts/compose.ts CUSTOMER_PROFILE.json INPUTS NEW_SITE > receipt.json
~~~

The first command produces a static site for its own origin. The second keeps the existing public site and adds a customer preview under `/products/`. Serve the output at the root of an HTTP origin. All assets use the same origin. The commands create local files only. A preview is never approval to publish.

Use [the executable example](scripts/guides.test.ts) for the schema. Profiles provide schema 1, name, theme (`graphite`, `orb` or `paper`), heading, intro, scope and products. Each product pins the exact ID, kind, tag, commit and lowercase SHA-256 of `INPUTS/<id>.json`. Supply a summary and optional label and availability notice. Each build selects one edition per product. Keep versioned URLs and retain prior trees separately when promoting a new edition.

- `review` includes the implementation links, recipes and developer inventory. Use only in access-controlled storage.
- `customer` selects reviewed examples and carries their source conditions and prerequisites forward. It excludes operation details, source references and unrecognised fields. Recheck editorial wording, licences, digest provenance and audience rights before distribution. The consumer owns host compatibility, observed availability and permissions.
- Generate into a fresh directory, verify the output receipt and use a separate clean build for each audience. CI exercises positive and negative fixtures without loading private data. Do not copy review bytes into public workflows, release archives or search indexes.

The release inventory is a record of what the producer declared. A deployment needs separate proof of configuration and working tasks.

### Guide performance and navigation

The first HTML response contains the real header, links, release notices and either product cards or a product introduction. Links also work as direct static routes. In a running guide, normal clicks update the URL and view together. Modified clicks, source links and downloads keep their browser behaviour. A failed transfer can be retried while the previous view stays visible.

The catalogue is embedded in the page. A tab retains up to six verified editions in memory. Small collections can load after first paint when the browser permits, up to three products and a combined 224 KiB. Larger sets load when a reader points to, focuses or chooses a product. A compact base64 gzip transfer copy is produced only when it saves at least 20 percent. The original audience JSON remains available for download and older clients. Both copies contain the same information and must have identical access controls.

The test suite checks the sample page and its initial assets against a 200 KiB budget, pre-rendered links, pack equivalence, cache bounds and retries. The two Latin font subsets can be regenerated with `python3 scripts/subset-guide-fonts.py` using the pinned tool versions in that file. Keep both original OFL notices with any copy.
