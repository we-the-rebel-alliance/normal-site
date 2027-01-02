# Docs hub fixtures

These compact, complete synthetic OpenAPI 3.1 fixtures cover every offline edge case in about 430 lines total, so the test suite stays fast and deterministic:

- `identity.openapi.json` - 11 paths and 12 operations, all without `operationId`, with a mix of public operations and operations protected by the declared `bearerAuth` scheme and no document-level security block.
- `models.openapi.json` - 11 path entries and 18 operations: 7 explicit paths plus 4 Path Item `$ref` aliases, `allOf` with sibling `properties` and `additionalProperties: false`, `exclusiveMinimum: 0`, multi-type arrays `["string", "null"]` and `["string", "integer", "null"]`, and a `$ref` to a media example.
- `artifacts.openapi.json` - 10 paths and 10 operations from the HTTP API with a top-level `bearerAuth` security block and contract major 2; `artifacts-studio.openapi.json` - 4 paths and 5 Studio-only operations with no security blocks.
- `messaging-relay.openapi.json` - 7 relay operations with declared `BearerAuth` and non-Bearer `MessagingDeviceAuth` (`apiKey` in header); `messaging-messagingd.openapi.json` - 6 local daemon operations on the socket-only listener.
- `artifacts.features.json` is a public projection of real rows (`artifacts.feature-matrix/v1`). Public projection rows omit source witnesses, internal paths and verification gates. `artifacts.private.features.json` keeps the full witness, gate and path shape for the private-engineering test.
- `customer.profile.json` selects the `customer` audience with `identity.customer.json` and `models.customer.json`. Those approved customer inputs carry only outcomes, setup, examples and limitations, with an explicit customer approval marker and matching product editions. Tests rebuild the customer site under two unrelated brands and cover refused approvals, unknown fields, evidence strings and isolation from the builder and private fixtures.
- The two builder profiles exercise the same four-service input under two unrelated brand profiles.
- `identity.features.json`, `models.features.json` and `messaging.features.json` use `rebel.feature-matrix/v1` with representative rows (6 each; 25 feature rows in total across the four services) and no verification gates. Identity rows declare `Released`, `Limited` and `Conditional` release availability and map three capabilities to the recorded probe; models, artifacts and messaging leave release availability and runtime capability Unknown.
- `identity.conformance.json` contains three passing checks and one `conditional` check, so it demonstrates an unproven conformance report that is not independent proof.
- `identity.runtime.json` is a grounded `rebel.runtime-probe/v1` record for `GET /v1/features` with `auth: none`, an observed timestamp and available and degraded capability states.
- `identity.evidence.json` has strict exporter summaries wrapped with feature targets: one accepted record for `IDN-F-001`, one `unverified` record for `IDN-F-002` and one accepted record for `IDN-F-003` that has no feature trust binding.
- `identity.trust.json` is the separate operator trust input binding the exact evidence and runtime probe file hashes, subject, edition `v0.0.12`, feature `IDN-F-001`, commit, tree, sequence and tier. Without it no proof is Verified and runtime is Unknown.
- `identity.faces.json` declares `direct`, `indirect`, `intentionally-absent` and `unsupported` dispositions across the five faces.
- `artifacts.private.features.json` adds a signed evals scorecard for `AF-F-001` and an accepted inline bloodproof record for `AF-F-027`, alongside gates, source paths and witnesses. Producer JSON alone never verifies either row.

Unrelated platform brick names and unrelated cookie prose were removed from the synthetic OpenAPI fixtures so the public white-label leak test can scan every output file without exceptions. The optional live check in `scripts/docs-hub/live.ts` verifies the current upstream documents directly with `gh api`.
