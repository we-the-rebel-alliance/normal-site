# Offline release inputs for the docs hub

`scripts/docs-hub/release-inputs.ts` is an additive adapter that turns explicitly approved, integrity-checked local service and plugin release inputs into the existing `rebel.docs-profile/v1` format and the input files that the existing generator already reads. It does not change the site release protocol, workflows, or deployments, and it makes no network requests.

The adapter writes a fresh staging directory containing:

- `profile.json`, a validated `rebel.docs-profile/v1` profile;
- verified OpenAPI 3.1 documents, feature matrices, capabilities, conformance files, cookbooks, plugin package manifests and any file theme;
- normalised `rebel.capabilities/v1` and `rebel.conformance/v1` files for plugin releases.

It validates the staged directory with the existing `loadSite` loader before renaming it into place, and the optional build command renders it through the existing `buildDocsHub` generator.

## Manifest

The manifest is strict JSON using schema `rebel.docs-release-inputs/v1`. Duplicate keys and unsupported fields are refused.

```json
{
  "schema": "rebel.docs-release-inputs/v1",
  "audience": "public-builder",
  "brand": {
    "id": "example",
    "name": "Example Platform",
    "domain": "docs.example.invalid",
    "docsUrl": "https://docs.example.invalid",
    "accentHex": "#0f766e"
  },
  "approval": {
    "approved": true,
    "reference": "release-review-42"
  },
  "themeCss": {
    "file": "theme.css",
    "sha256": "64 hexadecimal characters"
  },
  "inputs": [
    {
      "id": "notes",
      "name": "Notes",
      "kind": "service",
      "tag": "v1.2.3",
      "visibility": "public",
      "summary": "Notes service for example records.",
      "release": {
        "repository": "example/notes",
        "tag": "v1.2.3",
        "version": "1.2.3",
        "commit": "40 hexadecimal characters",
        "approved": true,
        "approval": "review-notes-17",
        "source": "local",
        "availability": "Released"
      },
      "checksums": {
        "file": "SHA256SUMS",
        "sha256": "64 hexadecimal characters"
      },
      "specs": [
        {
          "id": "http",
          "label": "Notes HTTP API",
          "file": "openapi.json",
          "runtimePath": "https://notes.example.invalid"
        }
      ],
      "featureMatrix": { "file": "features.json" },
      "capabilities": { "file": "capabilities.json" },
      "conformance": { "file": "conformance.json" },
      "faces": { "file": "faces.json" },
      "cookbooks": [
        {
          "title": "Check the service",
          "summary": "Read the health operation.",
          "file": "cookbook.md"
        }
      ]
    }
  ]
}
```

`brand` uses the existing profile brand fields. A theme file is declared through the top level `themeCss` reference. Inline `brand.themeCss` CSS is accepted only when it contains safe CSS declarations, which the existing profile validator checks.

## Approval and local integrity

Approval is explicit at two levels:

- the manifest has `approval.approved: true` and a non-empty `approval.reference`;
- every input has `release.approved: true` and a non-empty `release.approval`.

Every input also has local release metadata: `repository`, `tag`, `version`, `commit` (40 hexadecimal characters), and optional `source` set to `local` when present. The input `tag` must match `release.tag`. For a plugin input, the package manifest `version` must match `release.version`. An operator may declare release availability with `release.availability` (`Released`, `Limited`, `Conditional` or `Unknown`, case-insensitive). It is passed through as the product `release` object with the approved tag and version; when it is omitted, no product release availability is invented and feature rows stay `Unknown` unless they declare their own. Invalid availability is refused.

All source paths are relative to the manifest directory. Absolute paths, URLs and schemes, control characters, paths that escape the manifest directory, symbolic links and non-regular files are refused. A source file may be declared only once across the manifest, so two surfaces or inputs cannot silently share a file.

Each resource reference has `file` and either an inline `sha256` digest or an input-level `checksums` reference to a `SHA256SUMS` file. The checksums file itself has a required `sha256` digest. It uses standard `sha256sum` lines of the form `<64 hex>  <relative path>` or `<64 hex> *<relative path>`. Duplicate lines, malformed lines, missing entries and conflicting digests are refused. A reference with an inline digest is accepted when the checksums file does not list it, which covers a package manifest extracted from an approved archive, and the digest must agree when the file is listed too. Every source is read once, verified against the approved digest, and the verified bytes are staged. A mismatch stops materialisation before any output directory is created.

## Service surface separation

Each service input declares one or more `specs`. Each entry is one surface:

- `id` is the surface id and must be unique within the product;
- `label` is the surface label;
- `file` and `sha256` or checksums identify the OpenAPI 3.1 JSON document;
- optional `runtimePath`, `listener` and `contractMajor` pass through to the existing profile.

The adapter refuses duplicate surface ids, reused specification files, non-3.1 documents, external references, duplicate canonical operations and a document whose `x-surface` extension disagrees with its surface id. Each surface remains a separate `specs[]` entry in the generated profile, so the existing generator keeps distinct operation keys, listeners and pages per surface. Plugin inputs do not declare HTTP surfaces and are refused if they include `specs`.

## Faces, evidence and runtime probes

Both service and plugin inputs may declare an optional verified `faces` reference. The JSON is parsed and validated as a `rebel.faces/v1` map before it is staged as `<id>/faces.json`; invalid dispositions, duplicate faces and unknown fields fail closed.

`evidence` and `runtimeProbe` are optional verified digest references for services and plugins, but they are **private-only**:

- the input must have `visibility: "private"`, and the manifest audience must be `private-engineering`; declaring either field on a public input or in a `public-builder` manifest is refused as a private reference before the file is read;
- both references use the same local path, `sha256` or input `checksums` verification rules as other JSON resources and are staged byte-for-byte as `<id>/evidence.json` and `<id>/runtime-probe.json`;
- a verified digest is integrity only. The manifest approval and producer JSON never make proof verified or runtime grounded. Only the existing `rebel.evidence-trust/v1` operator trust input passed separately to the builder can bind the exact staged file path, SHA-256 digest, product, edition, subject/feature or service; without it the private site keeps proof `unverified` and runtime `Unknown`;
- `loadSite` and the generator ignore `evidence` and `runtimeProbe` for public-builder and customer audiences, and the adapter never stages those files for a public input.

## Plugin package manifests and conformance

A plugin input requires a verified `packageManifest` and a verified `conformance` file.

The package manifest must be a JSON object with `name`, `version` and `capabilities`. The adapter normalises capabilities into `rebel.capabilities/v1`:

- an explicit capability array under `capabilities`, `capabilities.capabilities` or `capabilities.items` is preserved by id, label, summary and optional status;
- otherwise the adapter derives entries from `capabilities.plugin`, `capabilities.methods`, `capabilities.sources`, `capabilities.actions` and `capabilities.events`;
- derived entries use status `Declared`, which states that the package manifest declares them and does not claim runtime or test proof.

Conformance accepts the existing `rebel.conformance/v1` checks array and the plugin report shape with `ok`, `findings`, `checks` and optional `unproven`, where `unproven` may be a non-negative count or an array of unproven entries with `id`, `path`, `reason` and optional `fix`. Failed checks and error findings are refused. Warning findings, a positive `unproven` count, a non-empty `unproven` array and unproven-like statuses such as `unproven`, `unverified`, `skipped`, `pending`, `unknown` or `conditional` remain visible as `unproven` checks and add a `Release verification summary` row with status `unproven`. A passing summary is recorded only when the report is explicitly `ok` with no unproven items or warnings. The adapter never upgrades an unproven result to verified.

### Approved public conformance projection

Released plugin conformance reports often include freeform source notes, paths and fix text that are not safe for a public audience. A conformance reference may opt in to a minimal public status projection with its own explicit approval:

```json
"conformance": {
  "file": "conformance.json",
  "projection": {
    "mode": "public-check-statuses",
    "approved": true,
    "approval": "release-review-projection-reference"
  }
}
```

The projection requires `mode: "public-check-statuses"`, `approved: true` and a non-empty `approval` reference. Missing, false or malformed approval and unknown fields are refused. When approved, the projection preserves each warning finding and each unproven item as an individual `unproven` check row, preserves raw check statuses, and records the unresolved item and warning finding counts in the summary. It replaces every check note with fixed safe text and omits all freeform messages, paths, reasons, fixes, commands and descriptions. Unsafe check names are replaced with positional labels. Without projection approval, the original normalisation and public-safety rejection of unsafe freeform notes remain unchanged.

Public inputs are scanned for private markers before conformance normalisation or projection, and plugin package manifests are scanned before capability normalisation. For a `public-builder` input, and for an input with `visibility: "public"` in a mixed `private-engineering` manifest, a raw `visibility` or `x-visibility` marker that is not exactly `public`, an `x-internal: true` marker, a witness key or an inline non-public visibility marker is refused even when the projected output would omit the field. A private input in a `private-engineering` manifest may contain those raw private markers; normalisation still emits only its allowlisted public capability and conformance fields, and the staged site remains private-engineering only.

## Audience isolation and visibility

Audience and product visibility are enforced separately, and public and private materials are never mixed in a public profile:

- `public-builder` requires every input to have `visibility: public`; a manifest that combines both visibilities is refused before any output is written;
- `private-engineering` accepts public inputs, private inputs, or a mixture of both. Each product keeps its declared `visibility` in the staged profile;
- every input with `visibility: public`, even inside a `private-engineering` profile, still receives the public-safety scan and cannot declare private-only `evidence` or `runtimeProbe` references. Its content therefore stays safe if the same public product is selected by a public-builder profile;
- private inputs may carry the private-only evidence and runtime probe references plus private source paths, witnesses and gates; those remain confined to `private-engineering` builds.

The existing public-safety scan applies to every staged document, feature matrix, capability list, conformance file, faces map, cookbook and profile of a public input. In a genuine OpenAPI 3.1 document, a property named `visibility` inside a Schema Object `properties` map may hold an object Schema Object, such as a conversation visibility enum; the subtree is still scanned normally. Everywhere else `visibility` and `x-visibility` must be the exact string `public`, `x-internal: true` is refused, and malformed `visibility` property values fail closed.

The `customer` audience remains a separate, isolated profile and is deliberately not accepted by this adapter. A customer profile uses its own `rebel.customer-input/v1` shape with its own explicit customer approval, edition match and content allowlist, reads no release metadata, OpenAPI documents, feature matrices, conformance, evidence, probes, faces or cookbooks, and must not carry internal release references or private material. Extending this release-input manifest to produce customer profiles would bypass that isolated approval boundary, so a manifest with `audience: "customer"` is refused. Build customer profiles only with the existing isolated customer profile schema.

## Commands and API

```sh
# Stage verified profile inputs only.
bun run scripts/docs-hub/release-inputs.ts MANIFEST.json STAGE_DIR

# Stage inputs and build the site with the existing generator.
bun run scripts/docs-hub/release-inputs.ts MANIFEST.json STAGE_DIR SITE_DIR

# Build a private-engineering site with an external operator trust input.
bun run scripts/docs-hub/release-inputs.ts MANIFEST.json STAGE_DIR SITE_DIR TRUST.json
```

The module exports `loadReleaseInputs`, `materializeReleaseInputs` and `buildReleaseDocsHub`. All accept local manifest paths only. `materializeReleaseInputs(manifestPath, outDir, trustInput?)` and `buildReleaseDocsHub(manifestPath, stageDir, siteDir, trustInput?)` accept an optional independent operator trust input after their existing arguments, matching `loadSite` and `buildDocsHub`; the existing three-argument and two-argument calls keep working. `trustInput` is read only for `private-engineering` profiles and is never read from the manifest, a release input or producer JSON. For private-engineering profiles it is validated during materialisation as well as during the build, so an invalid or missing trust file fails before a stage or site is exposed. `materializeReleaseInputs` and `buildReleaseDocsHub` require a fresh destination and leave no output behind when validation fails. The CLI accepts the trust path only with a site directory.

## Tests and limits

Run the offline tests with:

```sh
bun test scripts/docs-hub/release-inputs.test.ts
```

The tests create synthetic service and plugin workspaces, verify successful staging and rendering through the existing generator, and cover missing approval, checksum mismatches, malformed checksum files, path traversal, remote paths, symbolic links, duplicate keys, public-builder mixing refusal, private-engineering mixed visibility with per-product visibility and public-safety checks, surface conflicts, public leaks, plugin manifest and conformance failures, unproven display, optional faces for services and plugins, operator release availability, private-only evidence and runtime probe staging, external trust verification versus unverified producer claims, tampered trust digests, public private-only reference refusal, raw private markers accepted only for private visibility and refused for public inputs, customer audience refusal, approved conformance projection negatives and non-zero CLI exits.

This adapter accepts local JSON OpenAPI 3.1 documents and JSON metadata only. It does not unpack archives, convert YAML specifications, verify signatures or certificates, query live deployments, or publish releases. The approved manifest and its SHA-256 digests are the integrity anchor for the selected local files; they do not independently verify evidence or live runtime claims. Operator trust for those axes must come from the separate `trustInput` argument. Customer profiles remain outside this adapter and use the existing isolated customer profile schema.
