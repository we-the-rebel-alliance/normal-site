# normal-site

The public website for Normal at [itsnormal.ai](https://itsnormal.ai).

## Pages

- `/` : What Normal is and what works today
- `/download` : What can be downloaded today
- `/browser` : Normal Browser Chromium MV3 extension guide and installation
- `/self-host` : Self-host status, profiles and operator responsibilities (in development, no public release yet)
- `/privacy/browser` : Normal Browser extension privacy policy and Chrome Web Store permission disclosures
- `/privacy` : Normal platform privacy policy
- `/terms` : Normal terms of service
- `/support` : Support, troubleshooting, and security disclosure
- `/llms.txt`, `/index.md`, `/sitemap.xml`, `/robots.txt`, `/.well-known/security.txt`, `/404.html`

## Commands

```sh
bun run build
bun test scripts
bun run release -- --tag v0.0.0-beta --repository we-the-rebel-alliance/normal-site --out release
```

## Architecture

- Zero runtime dependencies and zero external font or script hosts.
- Self-hosted Inter Variable and OpenMono fonts compliant with the strict `font-src 'self'` Content-Security-Policy enforced by `normal-deploy`.
- Normal Mercury dark and light colour tokens with instant hover transitions.
- Tagged releases publish a deterministic `normal-site.tar`, `release.json`, and `SHA256SUMS` consumed by `we-the-rebel-alliance/normal-deploy`. Tags ending in `-beta` publish as GitHub prereleases.

## Optional docs hub

The brand-neutral docs hub builds a white-label static site from an explicit profile and producer inputs for one of three audiences: `customer`, `public-builder` or `private-engineering`. The customer projection renders only explicitly approved outcomes, setup, examples and limitations, and fails closed on missing approval, unknown fields, evidence strings and other audience inputs. See [docs-hub/README.md](docs-hub/README.md) for the schemas, output routes, safety rules and limitations. The base site build and release job do not read docs hub inputs or publish its output.

~~~sh
bun run scripts/docs-hub.ts PROFILE.json INPUTS NEW_OUTPUT
~~~

## Optional release guides

The offline compiler takes an explicit profile and a set of producer files. The default site build and public release job have no access to these files. Keep non-public inputs and previews outside this repository. Run the compiler in the consuming environment.

~~~sh
bun run scripts/guides.ts PROFILE.json INPUTS NEW_OUTPUT
bun run scripts/compose.ts CUSTOMER_PROFILE.json INPUTS NEW_SITE > receipt.json
~~~

The first command produces a static site for its own origin. The second keeps the existing public site and adds a customer preview under `/products/`. Compose replaces the `<!-- product-guides-link -->` marker in public pages, `llms.txt` and `index.md` with the customer Product Guides link. Serve the output at the root of an HTTP origin. All assets use the same origin. The commands create local files only. A preview is never approval to publish.

### Safe guide update checklist

1. Keep non-public inputs, profiles and previews outside this repository.
2. Run `bun run check` and confirm the base public build writes no `products/` or `assets/guides/` files.
3. Confirm public pages keep the `/self-host` route and contain no dead documentation host links, private repository claims, staging registry claims or private profile claims.
4. Keep guide schema version 1 and update the schema tests when a field changes.
5. Compose customer-only exports into a fresh local directory with `scripts/compose.ts` and review every changed page, `llms.txt`, `index.md` and `sitemap.xml`.
6. Recheck editorial wording, claims, digest provenance, licences and audience rights before distribution.
7. Never copy review output, private inputs or preview bytes into public workflows, release archives or search indexes.

Use [the executable example](scripts/guides.test.ts) for the schema. Profiles provide schema 1, name, theme (`graphite`, `orb` or `paper`), heading, intro, scope and products. Each product pins the exact ID, kind, tag, commit and lowercase SHA-256 of `INPUTS/<id>.json`. Supply a summary and optional label and availability notice. Each build selects one edition per product. Keep versioned URLs and retain prior trees separately when promoting a new edition.

- `review` includes the implementation links, recipes and developer inventory. Use only in access-controlled storage.
- `customer` selects reviewed examples and carries their source conditions and prerequisites forward. It excludes operation details, source references and unrecognised fields. Recheck editorial wording, licences, digest provenance and audience rights before distribution. The consumer owns host compatibility, observed availability and permissions.
- Generate into a fresh directory, verify the output receipt and use a separate clean build for each audience. CI exercises positive and negative fixtures without loading private data. Do not copy review bytes into public workflows, release archives or search indexes.

The release inventory is a record of what the producer declared. A deployment needs separate proof of configuration and working tasks.

### Guide performance and navigation

The first HTML response contains the real header, links, release notices and either product cards or a product introduction. Links also work as direct static routes. In a running guide, normal clicks update the URL and view together. Modified clicks, source links and downloads keep their browser behaviour. A failed transfer can be retried while the previous view stays visible.

The catalogue is embedded in the page. A tab retains up to six verified editions in memory. Small collections can load after first paint when the browser permits, up to three products and a combined 224 KiB. Larger sets load when a reader points to, focuses or chooses a product. A compact base64 gzip transfer copy is produced only when it saves at least 20 percent. The original audience JSON remains available for download and older clients. Both copies contain the same information and must have identical access controls.

The test suite checks the sample page and its initial assets against a 200 KiB budget, pre-rendered links, pack equivalence, cache bounds and retries. The two Latin font subsets can be regenerated with `python3 scripts/subset-guide-fonts.py` using the pinned tool versions in that file. Keep both original OFL notices with any copy.

### Complete private Normal reference

The complete collection is a separate, access-controlled developer site. It combines service examples, feature and API matrices, workflows, cookbooks, implementation links and plugin inventories. The guide selector distinguishes releases from development work. A plugin listing describes a standalone package. Check its declared runtime range and deployment requirements separately.

Collect the following files from reviewed producer checkouts in a private directory outside the site repository.

| Relative input path | Required data |
| --- | --- |
| `collection.json` | Repository `owner`, ordered `services` IDs, `runtime` service ID, manifest `hostKey`, `catalogue` repository ID and search `suggestions` as label and query pairs. See the [synthetic example](scripts/atlas.test.ts). |
| `input-provenance.json` | An array of triples `[id, producerCommit, tag]` for the services and `[catalogue, producerCommit, null]` for the catalogue. Pin full commit IDs. |
| `<id>.json` | One stable portable schema 1 export or one expanded release guide per service. Include examples, operations, interfaces, supplemental routes, journeys and the roadmap. |
| `<id>.extra.json` | For each portable export, the matching expanded guide with reviewed display corrections. The runtime guide can record a separate implementation commit. |
| `<runtime>.release.json` | Verified producer release metadata including the release tag, commit and engine version. |
| `plugins/content/` and `plugins/editions/` | The two reviewed copy tables, review fingerprints and one edition file per plugin, all from the same catalogue revision. |

Verify each producer release and the catalogue review before recording. Use fresh private destinations.

~~~sh
bun run scripts/atlas.ts record INPUTS NEW_RECEIPT_DIR
bun run scripts/atlas.ts build INPUTS NEW_RECEIPT_DIR/atlas.lock.json NEW_PRIVATE_SITE
~~~

Review the proposed lock against the producer commits, implementation sources, release versions, counts and checksums. Retain the immutable inputs, accepted lock and renderer commit together. The build rechecks the selection and rendered data before writing. Run it again with the same lock in a new directory to replay a review. Generate a new candidate and review all changes whenever a source, release or renderer changes.

Serve only the resulting site at the root of a private origin. The search index, downloads, transfer copies and CSV files include private data. Never copy them into the public build. The site validates compressed transfer copies against their original bytes and lists file checksums in `inventory.json`. Its initial assets are limited to 256 KiB. Search and release data load on demand.

The existing `bun run check` CI gate runs `scripts/atlas.test.ts` with synthetic catalogues, replay checks and drift tests. The private replay requires the real approved files in the consuming environment. Neither command deploys anything.
