# Client generation

Run `pnpm generate:api` from frontend with the frozen dependencies installed.
The script reads committed REST, problem and event contracts without a running
backend. The REST hash also catches changes that TypeScript cannot express.
`pnpm generate:api --check` compares regenerated outputs against both
generated directories, including the exact file lists. Delete obsolete
generated files after checking the contract diff. Never edit generated types.

## Dispatch entry size

From frontend, run `VITE_STORAGE_ORIGIN=https://localhost:8443 pnpm --filter web exec vite build --manifest` and
then `pnpm exec tsx tooling/scripts/entry-size.ts`. The W9 measurement
sums the compressed entry and its transitive static JavaScript imports
once per asset. Missing chunks or totals over 250 KiB fail the command.
Record the commit and byte count. Measure subsequent network and interaction
costs separately for opening an incident and for direct links.
