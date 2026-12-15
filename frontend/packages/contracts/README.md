# Client contracts

The shared package exports the problem catalogue, generated Zod validators for
event frames and a knownEvent check for the exact payload version. Envelope
validation alone cannot authorize a change. Unknown versions require resync.
The generic example fixture is intentionally absent from the payload register.

Generate from the repository contract files with `pnpm generate:api`. Test
with `pnpm --filter @rescuevision/contracts test` from frontend.
