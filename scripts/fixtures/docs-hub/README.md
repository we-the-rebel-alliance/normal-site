# Docs hub fixtures

These compact fixtures are derived from the real service contracts so the offline test suite stays fast and deterministic:

- `identity.openapi.json` keeps 12 paths from `crates/identity-proto/openapi.json`, all without `operationId`, with both protected and omitted security blocks.
- `models.openapi.json` keeps 11 explicit paths and 4 Path Item `$ref` aliases from `crates/models-api/src/openapi/openapi.json`.
- `artifacts.openapi.json` keeps 10 paths from the real HTTP API, and `artifacts-studio.openapi.json` keeps 4 Studio-only paths from `apps/console/studio.openapi.json`.
- `messaging-relay.openapi.json` and `messaging-messagingd.openapi.json` keep the relay and local daemon planes from `docs/spec/openapi/`.
- `artifacts.features.json` is a public projection of real rows from `docs/feature-matrix.json` (`artifacts.feature-matrix/v1`). Public projection rows omit source witnesses, internal paths and verification gates. `artifacts.private.features.json` keeps the full witness, gate and path shape for the private-engineering test.
- `identity.features.json`, `models.features.json` and `messaging.features.json` use `rebel.feature-matrix/v1` with representative rows derived from the real capability lists and operating surfaces of those services, because those repositories publish capability probes rather than matrix files.
- The two profiles exercise the same four-service input under two unrelated brand profiles.

Unrelated platform brick names and unrelated cookie prose were neutralised in the compact OpenAPI fixtures so the public white-label leak test can scan every output file without exceptions. The optional live check in `scripts/docs-hub/live.ts` verifies the current upstream documents directly with `gh api`.
