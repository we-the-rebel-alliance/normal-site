# Brand-neutral docs hub

This optional generator builds a static, white-label documentation hub from an explicit profile and a set of producer files. It reads OpenAPI 3.1 documents and optional feature matrices, then writes:

- `/` overview, `/products/<id>/` product pages, `/operations/` operation index and `/matrix/` cross-service feature matrix;
- `openapi/<product>/<spec>.json` canonical re-serialized copies of every selected document;
- `downloads/api.csv` and `downloads/features.csv` formula-safe exports;
- `llms.txt`, `inventory.json`, self-hosted Inter and OpenMono fonts, and a small progressive-enhancement script.

The base public site build is unchanged. The generator runs only when invoked directly:

```sh
bun run scripts/docs-hub.ts PROFILE.json INPUTS NEW_OUTPUT
bun run scripts/docs-hub/live.ts
```

## Profile schema

The profile uses `schema: "rebel.docs-profile/v1"` and contains:

- `audience`: `public-builder` or `private-engineering`.
- `brand`: `id`, `name`, `domain`, `docsUrl`, `accentHex`, plus optional `tagline`, `logoText`, `supportUrl` and `themeCss`.
- `products`: any subset of services. Each service declares `id`, `name`, `kind`, `tag`, `visibility`, `summary`, optional `listenerPolicy`, `specs`, optional `featureMatrix`, `capabilities`, `conformance` and `cookbooks`.

Every colour comes from ADR 0059 `tokens@1` `--brand-*` custom properties. `assets/hub.css` holds the canonical light and dark defaults; `assets/brand.css` holds the profile accent, contrast ink and optional `themeCss` override. `themeCss` accepts only `:root`, `[data-brand-mode=...]` and `@media (prefers-color-scheme: ...)` blocks declaring safe `--brand-*` values; comments, escapes, `url()`, `image-set()`, `expression()`, `data:`, `@import` and arbitrary selectors are rejected. A theme file is read only when the value names a file inside the input directory (or ends in `.css`). Fonts are copied from the repository's self-hosted Inter and OpenMono assets. No page asks an external font or script host, and the HTML ships a strict `script-src 'self'` CSP with no inline script.

## Operation identity and authentication

The canonical operation key is:

```text
<producer>:<surface>:<contract_major>:<METHOD>:<canonical_path_template>
```

It stays stable when a document omits `operationId`. Local JSON Pointer references are resolved, including Path Item `$ref` aliases and recursive component schemas. When an OpenAPI document omits `security`, operations are labelled `auth: unspecified in spec` rather than claiming to be unauthenticated. A listener policy may state an explicit authentication rule for the spec header.

## Audience allowlisting

`public-builder` validates every input before rendering and fails closed when it sees:

- a product, feature row, cookbook or other input whose `visibility` or `x-visibility` is not exactly `"public"` when present;
- `x-internal: true`, any `witness`/`witnesses` key with content, or any feature gate/verification command;
- internal source paths (including `./` and bracket/assignment prefixes), local filesystem paths, repository blob/commit/tree links, raw GitHub links or full commit hashes;
- duplicate JSON keys or symlinks that escape the input directory.

`private-engineering` accepts those inputs and renders the published verification gate, source path and witnesses in the feature matrix.

## Tests and fixtures

`scripts/docs-hub.test.ts` runs offline against compact representative fixtures under `scripts/fixtures/docs-hub/`. The fixtures cover identity without `operationId`, models Path Item aliases, artifacts with Studio-only browser data and feature matrix rows, and messaging with relay and daemon specifications. The test builds the same four-service hub under two unrelated brand profiles and checks that the public brand contains no other brand name and no external host.

The optional `scripts/docs-hub/live.ts` script fetches the current documents from GitHub with `gh api` and checks the real operation counts and alias resolution. It is not part of the offline test suite.
