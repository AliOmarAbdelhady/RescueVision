# Demo

There are two demos with the same made-up disaster: the local one below, and [the public one](#the-public-demo) on the website.

A full RescueVision stack on one computer, filled with a made-up disaster in downtown Cairo. The services, sign-in, permissions, routing, live updates and hazard rules are the real ones. The people, phone numbers, events and damage grades are fictional.

## Start and stop

Docker, Node with pnpm, and OpenSSL are needed.

```
deploy/demo/demo.sh up             # build what is missing, start, load the data the first time
deploy/demo/demo.sh reset          # erase the demo data and load a fresh copy (about a minute)
deploy/demo/demo.sh code +201000000001   # the last text message sent to a phone number
deploy/demo/demo.sh stack logs api # any docker compose command
deploy/demo/demo.sh down           # stop; the data is kept
```

Open https://localhost:8443. The certificate is made on this computer, so the browser asks once. Run `reset` before recording: event times are counted back from the moment the data is loaded. `up` reuses existing images; after a backend change remove `rescuevision/backend:demo` first.

Everything outside the repository is in `~/.rescuevision-demo` (`RV_DEMO_HOME`). It has its own Compose project, database volume and random secrets. Never use this overlay on a real server: the second sign-in step is fixed, and texts are written to a folder instead of being sent.

## Files to have first

Large map and picture files are not in Git. `demo.sh` stops with the missing name if one is absent from `~/.rescuevision-demo/cache`.

| File | What it is | Source and licence |
|---|---|---|
| `basemap.pmtiles` | street map of central Cairo (vector) | Protomaps build of OpenStreetMap, ODbL |
| `cairo_roads.json` | streets for routing (Overpass `out body` with nodes) | OpenStreetMap, ODbL |
| `cairo_vector.json` | building outlines read from the basemap | OpenStreetMap, ODbL |
| `kmaras_before.png`, `kmaras_after.png` | satellite pictures of Kahramanmaras, 2022 and 2023 | Maxar Open Data Program, CC BY-NC 4.0 |
| `kmaras_buildings.json` | building outlines for that area | OpenStreetMap, ODbL |
| `fonts/Noto Sans Regular/*.pbf` | street names in the phone app (optional) | Noto Sans, SIL OFL 1.1 |

## Accounts

Every staff password is `Rescue-Demo-2026`. The second step, when asked, is `111111`.

| Who | E-mail | What to show |
|---|---|---|
| Platform administrator | `admin@platform.demo` | agencies, model registry, repair prices, hazard rules |
| Government | `commander@gov.demo`, `analyst@gov.demo`, `admin@gov.demo` | leads the incident, reports to partners, damage and cost |
| Police | `commander@police.demo`, `analyst@police.demo`, `admin@police.demo` | closed roads, patrols, cordon |
| Ambulance | `commander@ems.demo`, `analyst@ems.demo`, `admin@ems.demo` | cases, triage, routes to hospitals with free beds |
| Fire and rescue | `commander@fire.demo`, `analyst@fire.demo`, `admin@fire.demo` | search missions, SOS, hazards |
| Crew leads (web and phone) | `cmd01@gov.demo`, `pat11@police.demo`, `amb07@ems.demo`, `rsq02@fire.demo`, `eng04@fire.demo` | own mission, own route, SOS |
| Citizens | `+201000000001` to `+201000000015` | ask for help, follow the request |

Sign-in is limited to ten attempts a minute from one computer.

## The story

`INC-2026-0007`, Downtown Cairo Earthquake and Flash Flood: buildings are down, water is close to a live power line, and four agencies share one incident. Crews move along real streets every few seconds. `INC-2026-0004` is an imagery exercise with real before and after satellite pictures.

A walk through the product in under two minutes:

| Seconds | Sign in as | Show |
|---|---|---|
| 0 to 25 | `commander@gov.demo` | dashboard, open the Cairo incident, live map full screen, compound hazard alert |
| 25 to 45 | citizen on the phone | ask for help with the current location |
| 45 to 65 | `commander@ems.demo` | the request arrives; turn it into a case; Directions from an ambulance to a hospital |
| 65 to 85 | `amb07@ems.demo` on the phone | the mission, the route on the map and each turn |
| 85 to 100 | `commander@police.demo` | closed roads and patrols; a route that avoids the danger zone |
| 100 to 110 | `rsq02@fire.demo`, then `commander@fire.demo` | an SOS from the phone appears on the console |
| 110 to 120 | `analyst@gov.demo` | before and after pictures, damage by building, the published report |

## The phone app

Build a development or release build with `EXPO_PUBLIC_API_URL` and `EXPO_PUBLIC_STORAGE_ORIGIN` both set to `https://localhost:8443`. Trust the demo certificate in the simulator and place it in Cairo, so that "Use my current location" lands inside the incident:

```
xcrun simctl keychain booted add-root-cert ~/.rescuevision-demo/caddy/caddy/pki/authorities/local/root.crt
xcrun simctl location booted set 30.0479,31.2432
```

### Android emulator

Start the demo stack first. With the workspace dependencies, JDK 17, the Android SDK and an ARM64 emulator available, run the following from the repository root. Set `ANDROID_SERIAL` if more than one device is connected. For an x86-64 emulator set `RV_ANDROID_ABI=x86_64` before building.

```sh
deploy/demo/android.sh
adb reverse tcp:8443 tcp:8443
adb install -r "${RV_DEMO_HOME:-$HOME/.rescuevision-demo}/RescueVision-demo.apk"
adb emu geo fix 31.2432 30.0479
adb shell am start -n org.rescuevision.field/.MainActivity
```

The build uses a temporary Android release source set to trust the public demo certificate for localhost. It removes the source set on exit. Keep the APK local. Repeat the port forwarding after restarting the emulator and rebuild when the demo certificate changes.

### Personalization

Open Settings to show the agency scene, glass, motion and light or dark mode. The web console also has compact lists. A staff profile can change its name and phone on the server. Photos stay in the current browser tab or mobile device and clear on sign-out.

## The public demo

https://rescuevision.app/start lets anyone sign in with one tap, on the website or in the Android app. It opens a second, separate stack on the server at `/demo`: its own database, storage and secrets, the same images as the real service, and no connection to the real data. A bar at the top always says that it is a demo.

```
deploy/demo/public.sh release       # follow the released version (runs after each release)
deploy/demo/public.sh reset         # erase what visitors did and load fresh data (about two minutes)
deploy/demo/public.sh stack logs api
```

- **Before presenting, run `reset`.** Event times count back from the moment the data is loaded, and visitors may have changed things. `rv-demo-reset.timer` also does it every night at 04:00 Cairo time.
- One-tap sign-in works only for the fixed list of fictional people in `deploy/demo/public.py`. Passwords, sign-in codes, invitations and suspending users are switched off there, so a visitor cannot lock others out.
- Everyone shares the same incident. Each citizen visitor gets a new made-up phone number, so nobody sees another visitor's request in "my requests".
- The big files from [Files to have first](#files-to-have-first) are in `/opt/rescuevision/demo/cache` (the basemap and the fonts are not needed there).
- How it reaches the server: [DEPLOY.md, "Public files"](DEPLOY.md#public-files).

## Say this when presenting

- Damage grades are illustrative. In the satellite exercise they follow how much each roof changed between the two pictures, recorded under the model name `demo-pixel-change`. They are not results of a trained model.
- Repair costs use the seeded price table, not market prices.
- Credit Maxar Open Data (CC BY-NC 4.0) and OpenStreetMap contributors in any recording.
