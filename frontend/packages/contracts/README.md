# Client contracts

The shared package exports the problem catalogue, generated Zod validators for
event frames and a knownEvent check for the exact payload version. Envelope
validation alone cannot authorize a change. Unknown versions require resync.
The generic example fixture is intentionally absent from the payload register.

Generate from the repository contract files with `pnpm generate:api`. Test
with `pnpm --filter @rescuevision/contracts test` from frontend.

The register test compares every OpenAPI method and path, Idempotency-Key header
and line reference with docs/frontend-plan/01-operations.md. Refresh that register
and its merged revision when a contract changes. The check covers declared
operations only. Authorization and refusal behavior require separate evidence.

The contract tests read files above the frontend workspace. Turbo runs them
on every invocation so that a change to the API or the documentation cannot
reuse a passing result from another revision.
