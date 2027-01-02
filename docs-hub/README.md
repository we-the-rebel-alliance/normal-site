# Brand-neutral docs hub

This optional generator builds a static, white-label documentation hub from an explicit profile and a set of producer files. It supports three isolated audiences: `customer`, `public-builder` and `private-engineering`. Every input is validated before any file is written, and the output is a fresh local directory.

## Usage

The base public site build is unchanged. The generator runs only when invoked directly:

```sh
bun run scripts/docs-hub.ts PROFILE.json INPUTS NEW_OUTPUT
bun run scripts/docs-hub/live.ts
```

Keep profiles and non-public inputs outside the repository. The offline tests use compact synthetic fixtures under `scripts/fixtures/docs-hub/`. The live script is optional and is not part of the offline test suite.

## Profile schema

The profile uses `schema: "rebel.docs-profile/v1"` and contains:

- `audience`: `customer`, `public-builder` or `private-engineering`.
- `brand`: `id`, `name`, `domain`, `docsUrl`, `accentHex`, plus optional `tagline`, `logoText`, `supportUrl` and `themeCss`.
- `products`: any subset of services. Each service declares `id`, `name`, `kind`, `tag`, `visibility`, `summary` and, for the selected audience, the matching input files.

Builder and engineering profiles can select `specs`, `listenerPolicy`, `release`, `featureMatrix`, `capabilities`, `conformance`, `runtimeProbe`, `evidence`, `faces` and `cookbooks`. See [offline release inputs](../docs-hub-release-inputs.md) for staging released contracts and plugin inputs.

### Audiences

- `customer`: Approved outcomes, setup, examples and limitations for customers. Each product references one distinct `customer` input file. No OpenAPI documents, feature matrices, cookbooks, operations, source witnesses, gates or verification commands are read or rendered. Output routes are `/`, `/products/<id>/`, `/limitations/`, `llms.txt`, `inventory.json` and the shared brand assets.
- `public-builder`: Read-only OpenAPI 3.1 explorer, operation index, cross-service feature matrix, safe CSV exports and optional cookbooks. Public inputs are allowlisted.
- `private-engineering`: The public-builder view plus internal source witnesses, verification gates and private rows.

## Customer projection

A `customer` profile has this shape:

```json
{
  "schema": "rebel.docs-profile/v1",
  "audience": "customer",
  "brand": {
    "id": "example",
    "name": "Example Platform",
    "domain": "docs.example.com",
    "docsUrl": "https://docs.example.com",
    "accentHex": "#2563eb",
    "logoText": "Example"
  },
  "products": [
    {
      "id": "identity",
      "name": "Identity",
      "kind": "service",
      "tag": "v0.0.12",
      "visibility": "public",
      "summary": "Sign in and manage workspaces for a small team.",
      "customer": { "file": "identity.customer.json" }
    }
  ]
}
```

The profile is strict for this audience. Unknown fields on the profile, brand, product or customer reference are refused. Product entries that declare `specs`, `listenerPolicy`, `featureMatrix`, `capabilities`, `conformance` or `cookbooks` are refused, as are private products. Customer profiles must keep `visibility` equal to `public`.

Each product customer input must declare its own explicit approval and edition:

```json
{
  "schema": "rebel.customer-input/v1",
  "approval": { "audience": "customer", "approved": true },
  "product": "identity",
  "tag": "v0.0.12",
  "outcomes": [
    {
      "id": "owner-sign-in",
      "title": "Owner sign in",
      "summary": "The first owner can sign in on a new deployment.",
      "status": "Available"
    }
  ],
  "setup": [
    {
      "title": "Start a single owner deployment",
      "summary": "Keep the owner credential in a private secret store.",
      "steps": [
        "Create a private configuration file and set the public issuer address.",
        "Start the service and open the first owner setup page."
      ],
      "example": "ISSUER_URL=https://identity.example.invalid"
    }
  ],
  "examples": [
    {
      "title": "Check service availability",
      "setup": "A running single owner deployment.",
      "outcome": "owner-sign-in",
      "example": "curl -fsS https://identity.example.invalid/.well-known/openid-configuration"
    }
  ],
  "limitations": [
    {
      "title": "Single owner setup",
      "detail": "Organisation wide roles are not part of this release."
    }
  ]
}
```

Every field in the customer input is explicitly approved and allowlisted. The approval object must contain only `audience: "customer"` and `approved: true`. The `product` and `tag` fields must match the selected product profile entry. `outcomes`, `setup`, `examples` and `limitations` are required non-empty arrays. Outcome `id` values must be unique lowercase identifiers, and an example `outcome` reference must resolve to a declared outcome. Unknown fields at any level are refused. This includes attempts to smuggle `operations`, `specs`, `source`, `witnesses`, `visibility`, `x-internal` or other audience fields.

The customer check also fails closed when any text contains source evidence or internal material, including GitHub links, full commit hashes, repository source paths, local filesystem paths, verification commands, `bloodproof`, `private-engineering`, `public-builder`, witness or verification gate wording, and internal markers. The generator only reads the referenced customer input files for a customer build. Other files in the input directory are never copied or rendered.

### Customer output and limits

The customer output uses the same brand-neutral shell, `tokens@1` `--brand-*` colour properties, self-hosted Inter and OpenMono fonts, offline CSS and progressive-enhancement JavaScript as the other audiences. The HTML keeps a strict `script-src 'self'` Content Security Policy with no inline script and no external font or script host. The theme file accepts only the safe `--brand-*` rules described below.

Customer pages contain approved outcomes, setup steps, examples and limitations with their setup conditions. They do not contain operation details, OpenAPI documents, feature matrices, CSV exports, capabilities, conformance results, cookbooks, source paths or evidence. `llms.txt` lists only built customer routes and approved text.

The generator checks structure and evidence boundaries only. It does not prove that an approved claim is true for a live deployment. The operator must review wording, licences, digest provenance, host compatibility, observed availability, permissions and audience rights before distribution. A local build is never approval to publish. Use a fresh output directory for every audience and keep customer builds separate from builder and private builds.

## Four independent status axes

Feature rows keep four independent axes instead of one mixed status label:

- **Code lifecycle**: `Active`, `Skeleton`, `Experimental`, `Deprecated` or `Removed`. A feature row uses `status`, `state` or `lifecycle` for this axis; any other value is refused before rendering.
- **Release availability**: `Released`, `Limited` or `Conditional`, or `Unknown` when no release availability is declared. A product `release` object may declare `availability`, `tag` and `version`; a feature row may declare `releaseAvailability` or `release` to override it. A product tag alone never implies an availability class.
- **Independently verified proof**: only a private-engineering product `evidence` record matching the strict `bloodproof.evidence-summary/v1` exporter schema and an explicit separate operator trust input can turn a feature Verified. Producer JSON alone never verifies anything. Inline feature `proof` fields, arbitrary `{kind: "bloodproof", status: "accepted"}` or `{kind: "evals", signed: true}` records, rejected or unverified summaries and conformance reports remain Not verified. Evals scorecards are held unverified until a trusted evals attestation schema exists. A conformance report is never independent proof, even when all its checks pass. Private-engineering gates and witnesses remain visible as implementation evidence and are labelled as not independent proof.
- **Live runtime capability**: `Unknown` unless an operator trust input pins the exact runtime probe file. A product `runtimeProbe` file uses schema `rebel.runtime-probe/v1` with `endpoint` (`method`, `path`, `auth`), an ISO `observed_at`, and a `capabilities` list of identifiers or `{id, state}` records. A feature row links to a probe entry through `capability` or `capabilities`. Producer probe JSON alone never grounds observed availability, inline runtime fields are ignored, and capability declarations in `capabilities` files do not establish live runtime capability.

### Operator evidence trust

`buildDocsHub` accepts an optional fourth trust input after `inputDir` and `outDir`; the CLI accepts it as the fourth argument (`bun run scripts/docs-hub.ts PROFILE.json INPUTS NEW_OUTPUT TRUST.json`). It is read only for `private-engineering`; `public-builder` and `customer` builds ignore it and never read product `evidence` or `runtimeProbe` files. Trust input must use schema `rebel.evidence-trust/v1` and is outside producer JSON:

```json
{
  "schema": "rebel.evidence-trust/v1",
  "attestations": [
    {
      "product": "identity",
      "file": "identity.evidence.json",
      "sha256": "64 lowercase hex characters of the exact evidence file bytes",
      "subject": "identity",
      "edition": "v0.0.12",
      "features": [
        {
          "feature": "IDN-F-001",
          "commit_sha": "40 or 64 lowercase hex characters",
          "tree_oid": "40 or 64 lowercase hex characters",
          "as_of_seq": 7,
          "tier": 2
        }
      ]
    }
  ],
  "runtimeProbes": [
    {
      "product": "identity",
      "file": "identity.runtime.json",
      "sha256": "64 lowercase hex characters of the exact runtime probe file bytes",
      "edition": "v0.0.12",
      "service": "identity"
    }
  ]
}
```

Unknown trust fields, duplicate attestations, duplicate feature bindings, malformed hashes and non-matching files fail closed. The evidence summary must contain exactly the exporter fields `schema`, `subject`, `as_of_seq`, `tip_hash`, `commit_sha`, `tree_oid`, `catalog_sha256`, `lock1_status`, `acceptance_verdict`, `tier`, `anchors_passed` and `anchors_applicable`, with optional `features_summary` counts. Accepted records must carry a non-genesis tip, valid commit, tree, catalogue hash, tier and lock-1 status, and the trust input must match the exact evidence file hash, subject, product edition (`tag`), explicit feature bindings, commit, tree, sequence and tier. The public builder never reads sensitive proof records or emits their details, so it reports Not verified and Unknown instead.

Deployment modes (`All`, `Local`, `One-Server`, `Cloud`) and the linked API contract are shown as context columns, not as status axes.

## Five-face map

A product may point `faces` at a JSON file with schema `rebel.faces/v1`. The file lists faces `http`, `sdk`, `cli`, `mcp` and `plugin` with an explicit disposition `direct`, `indirect`, `intentionally-absent` (also accepted as `absent`) or `unsupported`, plus an optional note. Duplicate faces or unknown dispositions are refused. Missing faces are reported as Unknown rather than assumed, and the product page always shows all five rows.

## Conformance honesty

`conformance` files accept checks arrays and plugin report shapes with `ok`, `unproven`, `findings` and `checks`. A failed check, error finding, `ok: false` or positive `unproven` count stays visible and makes the report ineligible as proof. Passing checks are report statuses only; they never set the independent proof axis to Verified. Offline release inputs may opt in to an explicitly approved public status projection that preserves individual unproven and warning counts while omitting all freeform source notes; see [offline release inputs](../docs-hub-release-inputs.md).

## Theme and offline assets

Every colour comes from ADR 0059 `tokens@1` `--brand-*` custom properties. `assets/hub.css` holds the canonical light and dark defaults; `assets/brand.css` holds the profile accent, contrast ink and optional `themeCss` override. `themeCss` accepts only `:root`, `[data-brand-mode=...]` and `@media (prefers-color-scheme: ...)` blocks declaring safe `--brand-*` values; comments, escapes, `url()`, `image-set()`, `expression()`, `data:`, `@import` and arbitrary selectors are rejected. A theme file is read only when the value names a file inside the input directory (or ends in `.css`). Fonts are copied from the repository's self-hosted Inter and OpenMono assets. No page asks an external font or script host, and the HTML ships a strict `script-src 'self'` CSP with no inline script.

## Operation identity and authentication

The canonical operation key is:

```text
<producer>:<surface>:<contract_major>:<METHOD>:<canonical_path_template>
```

It stays stable when a document omits `operationId`. Local JSON Pointer references are resolved, including Path Item `$ref` aliases and recursive component schemas. When an OpenAPI document omits `security`, operations are labelled `auth: unspecified in spec` rather than claiming to be unauthenticated. A listener policy may state an explicit authentication rule for the spec header.

## Allowlisting for builder audiences

`public-builder` validates every input before rendering and fails closed when it sees:

- a product, feature row, cookbook or other input whose `visibility` or `x-visibility` is not exactly `"public"` when present; the only exception is a property named `visibility` whose value is an object Schema Object inside a genuine OpenAPI Schema Object `properties` map, whose subtree is still scanned normally;
- `x-internal: true`, any `witness`/`witnesses` key with content, or any feature gate/verification command;
- internal source paths (including `./` and bracket/assignment prefixes), local filesystem paths, repository blob/commit/tree links, raw GitHub links or full commit hashes;
- duplicate JSON keys or symlinks that escape the input directory.

`private-engineering` accepts those inputs and renders the published verification gate, source path and witnesses in the feature matrix. They remain labelled as implementation evidence and never populate the independently verified proof axis. Public-builder builds do not read `evidence` or `runtimeProbe` files at all; proof and runtime axes stay Not verified and Unknown without leaking details. New `release` and `faces` inputs and the public profile pass through the same public-builder allowlist scan.

## Tests and fixtures

`scripts/docs-hub.test.ts` runs offline against compact representative fixtures under `scripts/fixtures/docs-hub/`. The fixtures cover identity without `operationId`, models Path Item aliases, artifacts with Studio-only browser data and feature matrix rows, messaging with relay and daemon specifications, and the customer projection for identity and models. The tests build the same four-service builder hub under two unrelated brand profiles, build the customer projection under two brands, and check that each public brand contains no other brand name and no external host. Adversarial tests cover missing or altered customer approval, edition mismatches, unknown fields, empty sections, evidence strings, symlink escapes, duplicate keys and isolation from other audience files.

`scripts/docs-hub/status-axes.test.ts` covers recorded probes, the five-face map, proof records, conditional conformance and private implementation evidence. `scripts/docs-hub/release-inputs.test.ts` checks the offline staging adapter.

The optional `scripts/docs-hub/live.ts` script fetches the current builder documents from GitHub with `gh api` and checks the real operation counts and alias resolution. It is not part of the offline test suite.
