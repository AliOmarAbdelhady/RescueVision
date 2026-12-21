# RescueVision field app

Expo Router exposes two routes. Both use FieldShell for the wordmark, settings,
agency imagery and light or dark appearance. Each shell draws its photograph once.
The shell publishes the default palette before applying light mode so mounted
fields and panels update together. A short gradient protects the status bar
while keeping detail visible in the light photograph.
The header, account panels and settings use native glass where available and a
token-based surface elsewhere. Reduced transparency or increased contrast removes
the decorative layers. Gold arcs turn continuously unless reduced motion is enabled. The root layout loads the local fonts.

- `app/index.tsx` hosts staff sign-in, verification and the signed-in field list.
- `app/citizen.tsx` hosts citizen access and requests with a separate session.

Keep routes thin. Compose screens from `src/features/` and call native services
through the interfaces under `src/services/`. Use `@rescuevision/api` for data.
Configure `EXPO_PUBLIC_API_URL` and `EXPO_PUBLIC_STORAGE_ORIGIN` as HTTPS origins.
See the [staff guide](src/features/auth/README.md) and [service guide](src/services/README.md).

## Query tests

Give each test its own QueryClient. Unmount the view before clearing the client
in teardown so inactive queries do not keep Jest running for five minutes.
Run `pnpm --filter mobile test missions.test.tsx` from the frontend workspace
and check that the process exits normally.

## Field shortcuts

The signed-in staff list keeps its shortcuts in reach while scrolling. The first
shortcut returns to the SOS area for responders with SOS access, or to the
account area otherwise. The cases shortcut appears with the assigned case list.
Missions and inbox shortcuts scroll within the same list, preserving pending work.

## Store builds

Run EAS from this folder with the production profile. The profile sets both public origins to https://rescuevision.app and disables push registration. The inbox still refreshes when the app returns to the foreground. Enable push only after configuring the platform credentials and rebuilding with EXPO_PUBLIC_PUSH_ENABLED=true.

The app uses local version numbers. Before each subsequent submission, increment Android versionCode and iOS buildNumber in app.json. The store icon and adaptive foreground use the existing iris artwork. The adaptive background follows the splash background.

To check the JavaScript bundles locally, set the production profile environment variables from eas.json and run `pnpm exec expo export --platform ios --platform android`. Native signing and device checks require separate release builds.
