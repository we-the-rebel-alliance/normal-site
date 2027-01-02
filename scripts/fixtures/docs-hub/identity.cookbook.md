# Local bootstrap

This cookbook shows the shortest path from a clean checkout to a working local issuer.

## Steps

1. Start the service with the single-owner preset enabled.
2. Read the capability probe at `/v1/features` and confirm the expected capability ids.
3. Sign in through the local owner link and keep the session cookie on the same origin.
4. Call the project list with the issued access token.

The probe is the source of truth for what the running process serves. It reads no store.
