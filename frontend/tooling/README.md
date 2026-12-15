# Client generation

Run `pnpm generate:api` from frontend with the frozen dependencies installed.
The script reads committed REST, problem and event contracts without a running
backend. The REST hash also catches changes that TypeScript cannot express.
`pnpm generate:api --check` compares regenerated outputs against both
generated directories, including the exact file lists. Delete obsolete
generated files after checking the contract diff. Never edit generated types.
