# RescueVision frontend

Use Node 22.13+, 24.3+ or 26+ and pnpm 9.15.0 in this directory. Run
`pnpm install --frozen-lockfile`, then `pnpm dev:web` for the Vite console.
For the Expo development client, run `pnpm --filter mobile exec expo run:ios`
or `pnpm --filter mobile exec expo run:android` with the corresponding native
toolchain installed. Reconnect an installed client with `pnpm dev:mobile`.

`pnpm build` creates the web distribution and both native JavaScript bundles.
Native signing and installation are separate. From the repository root,
`make check-ui` installs the lockfile and runs lint, TypeScript and tests for
each workspace package. The web and native entry tests use Testing Library.
The shared i18n package checks English and Arabic key and placeholder parity.

See [frontend rules](../docs/FRONTEND.md) and the [roadmap](../docs/frontend-plan/07-roadmap.md).
The initial routes identify the app in the device language. Operational data
must come through the shared API package.

The workspace pins patched file matching dependencies used by Expo fingerprinting
and Jest coverage. On upgrades, check both with `pnpm audit --prod`,
`pnpm --filter mobile exec jest --coverage --runInBand` and
`pnpm --filter mobile exec fingerprint fingerprint:generate` before removing overrides.
