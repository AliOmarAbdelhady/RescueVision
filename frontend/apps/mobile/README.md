# RescueVision field app

Expo Router exposes two routes. Both use FieldShell for the wordmark, settings,
agency imagery and light or dark appearance. Each shell draws its photograph once.
The shell publishes the default palette before applying light mode so mounted
fields and panels update together. A short gradient protects the status bar
while keeping detail visible in the light photograph.
The header, shortcut bar, account panels and settings use Expo Liquid Glass on
supported iPhones. Other devices use a tinted gradient and rim. The dial and
iris animate at the top. SVG contours, signal rings, routes and report lines
decorate solid panels below. These drawings have no connection to incident data.
The root layout loads the local fonts.

NativeWind uses a 14-unit rem. The shared scale step 14 gives controls a
minimum height of 49 logical units. `theme.css` maps logical sizes to Yoga
dimensions. Keep coordinate geometry inside SVG artwork and map layers.

Case readouts and saved reports use the shared localized coordinate formatter
to preserve decimal precision. Text inputs keep editable values, and road IDs
and other operational identifiers stay unchanged across languages.

In Appearance, light or dark mode, scene backgrounds, glass and artwork motion
are independent preferences. SecureStore remembers them on this device. The
system can override transparency, contrast or motion. Citizen services start
with the river rescue scene, then show the ambulance scene for a help request
and the drone scene for request history.

The edit icon beside a signed-in staff member’s name opens their profile.
Name and phone changes use the staff account API. A local portrait belongs
to a single staff account and is removed on sign-out. Closing the profile
keeps the field list and its pending work mounted.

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

The app uses local version numbers. Before each subsequent submission, increment Android versionCode and iOS buildNumber in app.json. The store icon and adaptive foreground use the existing iris artwork. Expo reads the shared navy token for the adaptive icon and splash backgrounds at configuration time.

The iOS Face ID and foreground location prompts come from `permissions/en.json`
and `permissions/ar.json`. Keep these in sync. Updating a native permission
description requires a new native build.

To check the JavaScript bundles locally, set the production profile environment variables from eas.json and run `pnpm exec expo export --platform ios --platform android`. Native signing and device checks require separate release builds.

## Android download and updates over the air

The server builds the Android app that people download from the site. See
"Public files" in [docs/DEPLOY.md](../../../docs/DEPLOY.md). It sets RV_RUNTIME_VERSION to the
native fingerprint and RV_VERSION_CODE to the commit count. An installed app takes
new JavaScript and pictures from `/get/updates` while its fingerprint stays the same,
and offers a restart when one is ready. A native change needs a new download.
Other builds never look for updates. iOS uses the same files once its build exists.
