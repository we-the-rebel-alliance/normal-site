# Docs hub fixtures

These compact, complete synthetic OpenAPI 3.1 fixtures cover every offline edge case in about 430 lines total, so the test suite stays fast and deterministic:

- `identity.openapi.json` — 11 paths and 12 operations, all without `operationId`, with a mix of public operations and operations protected by the declared `bearerAuth` scheme and no document-level security block.
- `models.openapi.json` — 11 path entries and 18 operations: 7 explicit paths plus 4 Path Item `$ref` aliases, `allOf` with sibling `properties` and `additionalProperties: false`, `exclusiveMinimum: 0`, multi-type arrays `["string", "null"]` and `["string", "integer", "null"]`, and a `$ref` to a media example.
- `artifacts.openapi.json` — 10 paths and 10 operations from the HTTP API with a top-level `bearerAuth` security block and contract major 2; `artifacts-studio.openapi.json` — 4 paths and 5 Studio-only operations with no security blocks.
- `messaging-relay.openapi.json` — 7 relay operations with declared `BearerAuth` and non-Bearer `MessagingDeviceAuth` (`apiKey` in header); `messaging-messagingd.openapi.json` — 6 local daemon operations on the socket-only listener.
- `artifacts.features.json` is a public projection of real rows (`artifacts.feature-matrix/v1`). Public projection rows omit source witnesses, internal paths and verification gates. `artifacts.private.features.json` keeps the full witness, gate and path shape for the private-engineering test.
- `identity.features.json`, `models.features.json` and `messaging.features.json` use `rebel.feature-matrix/v1` with representative rows (6 each; 25 feature rows in total across the four services) and no verification gates.
- The two profiles exercise the same four-service input under two unrelated brand profiles.

Unrelated platform brick names and unrelated cookie prose were removed from the synthetic OpenAPI fixtures so the public white-label leak test can scan every output file without exceptions. The optional live check in `scripts/docs-hub/live.ts` verifies the current upstream documents directly with `gh api`.
