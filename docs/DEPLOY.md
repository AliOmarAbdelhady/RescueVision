# Deploy

One CPU-only Contabo server runs the whole demo with Docker Compose. Caddy is the only container with a public port. The plan and its price must be confirmed by the owner before renting; the architecture review suggested Contabo's Cloud VPS Plus 8 at about €28 a month (price and specifications not yet verified).

## Layout

```
deploy/
  compose.yaml           all services; profiles: core (default), ai, demo-data, dev
  Caddyfile              TLS, headers, /api proxy, static web files
  secrets/*.enc.yaml     SOPS + age encrypted; decrypted only on the server
  scripts/               deploy.sh, rollback.sh, backup.sh, check-restore.sh, publish.sh
  systemd/               publish after a release, reset the public demo at night
  demo/                  the local demo and the public demo
  runbooks/              restore, rollback, degraded service (one page each)
```

## Core stack

From the repository root, build the backend image as in [backend runtime](../deploy/backend.md), plus the database and proxy images.

```sh
docker build --platform linux/amd64 -f deploy/Postgres.Dockerfile -t rv-db:local deploy
docker build -f deploy/Caddy.Dockerfile -t rv-edge:local deploy
deploy/tests/stack.sh
```

Set RV_DATABASE_IMAGE and RV_CADDY_IMAGE to these images locally and immutable digests for releases. Supply RV_CADDY_DATA as a persistent directory writable by UID 10001, and RV_SECRET_ROOT/db/password as a private PostgreSQL initialization password readable by the postgres container user. Use db:5432/rescuevision in the application DSNs. PostgreSQL uses its own persistent volume and normal durability settings. Only Caddy publishes ports, on loopback by default. Never use the test database image in this stack.

The five core services start without a profile. Run `docker compose -f deploy/compose.yaml up -d --wait` after preparing the secret files below. The dev profile adds a disposable readiness probe with `docker compose -f deploy/compose.yaml --profile dev run --rm check`. Use `docker compose -f deploy/compose.yaml down` to stop without deleting the database. AI services remain separate until the AI team supplies approved images.

## First start

Under RV_SECRET_ROOT/db supply password for postgres and four separate login passwords in rv_api, rv_citizen_api, rv_worker and rv_bi. Use 32 to 128 random URL-safe letters, digits, underscores or hyphens for each login. Match the API and worker DSNs to these files. Restrict this directory to the database user. An empty PostgreSQL volume initializes the schema, ordered migrations and reference data, then creates each login in its corresponding existing app, citizen, worker or readonly group. No demo users are created. A missing completion marker blocks readiness. Investigate an interrupted bootstrap before recovering a volume. Never remove persistent data to retry. Existing volumes skip initialization, so changing a file alone does not rotate a password.

Supply bucket/access and bucket/secret readable by UID 10001 for a dedicated provisioning identity defined in seaweedfs/s3.json. Allow it to check and create the named bucket. Configure no anonymous identity. The one-shot bucket service checks for anonymous listing and gates both runtime processes. To check a disposable stack run `deploy/tests/provision.sh` with COMPOSE_FILE set to the absolute deploy/compose.yaml path.

## Deployment status

The [backend runtime](../deploy/backend.md) provides an API and worker image and a private Compose fragment for those processes and authenticated storage. The full layout above is the target. The following work remains before a public release.

- **O1 and O2.** Supply private model services. Supply DNS, trusted proxy addresses, storage capacity and production limits. Validate each profile and real TLS, SSE and browser transfers together.
- **O3.** Provision service credentials, SOPS and age material. Separate the shared settings requirements by process and rehearse rotation.
- **O4.** Schedule the off-host snapshot and verify recovery time with representative volumes and the owner’s recovery key.
- **O5.** Connect operational samples to the dashboard and confirm external probe and alert delivery.
- **O6.** Supply authenticated build provenance and rehearse the release runbook on the target server. Confirm the server plan with the owner.

## Rules

| ID | Rule | Gate |
|---|---|---|
| O1 | Images are multi-stage, based on digest-pinned bases, run as a non-root user with a read-only filesystem, `no-new-privileges` and dropped capabilities, and contain no secrets or build tools. | hadolint; image inspection |
| O2 | Every service declares CPU, memory and PID limits, a healthcheck, its networks and a graceful stop. Only Caddy publishes ports; AI services and storage sit on a private network. | `docker compose config` per profile; live checks |
| O3 | Secrets are SOPS + age files mounted per service; the age key is kept off the server's backups and with the owner. Rotating a secret is rehearsed. | Image and bundle secret scans |
| O4 | Daily encrypted backups of PostgreSQL, SeaweedFS objects and their manifest to a separate location; a monthly and pre-release restore drill into a fresh namespace checks data, RLS logins, sample media and event replay. Starting targets: lose at most 24 hours, restore within 2 hours. | `deploy/scripts/check-restore.sh` |
| O5 | Monitoring: request latency and errors, uptime checked from outside the server, outbox age, job queue depth, SSE lag, CPU, memory, disk and backup age. Alerts contain no personal data. Logs have a disk cap. | Fault-injection drill |
| O6 | Every release has image and model digests, the previous compatible set, stop conditions and a rehearsed rollback. A rollback across an incompatible migration is not allowed; fix forward. | Release check |

## Backup and restore drill

Run the following from the same release checkout with the same Compose project name, environment and service credentials as the source. Install Bash, Docker Compose, OpenSSL, tar and GnuPG. Set TMPDIR on encrypted scratch space large enough for the uncompressed snapshot and restored data. Provide RV_BACKUP_DIR on a verified, separately mounted off-host destination. Import only the owner's public encryption key on the server and set RV_BACKUP_RECIPIENT to its independently verified 40-character fingerprint. Never include the private key, SOPS files or age key in the archive.

Schedule `deploy/scripts/backup.sh` daily in a maintenance window with a single-run lock and an alert on failure. Confirm the remote mount first. The script stops intake and workers, dumps PostgreSQL, records ordered event rows and counts, hashes the private objects and archives the stopped storage volume. It resumes the services before encryption and publishes only the finished encrypted file. Do not run releases, manual writes or another backup concurrently. Budget downtime for a full object read and copy. Check readiness after any interruption.

Monthly and before release, run `deploy/scripts/check-restore.sh /absolute/path/to/snapshot.tar.gpg` on an isolated recovery host with the matching release and trusted decryption key. This implements the planned check-restore gate without a Makefile target. Use only authenticated, trusted backup sources. The script starts a random private project with fresh data, restores into a separate database, replays retained event rows in cursor order, checks a real app login sees no unscoped events, and downloads every object to compare SHA-256 manifests. Empty media or events fail the drill. Record elapsed time and snapshot age, investigate any failure, and block release beyond 2 hours recovery or 24 hours data loss. The drill removes only its own volumes. Never promote a drill automatically. Run `deploy/tests/snapshot.sh ARCHIVE` on the recovery host to check rejection of a truncated copy and successful recovery of the original.

## Release pipeline

Run `deploy/scripts/provision-host.sh <hostname>` once as root on a fresh host with Docker and Compose. It creates `/opt/rescuevision` with generated secrets readable only by each service's user, the data directories and `stack.env`. Running it again never replaces a secret. These files are not yet SOPS encrypted (O3), so include them in the owner's private recovery copy. The script starts with `RV_TLS_MODE=local`. Set `public` in `stack.env` only after the hostname resolves to the host, so failed certificate requests do not reach the issuer's rate limit. Set `RV_TRUSTED_PROXIES` to the subnet of the private Compose network.

`deploy/scripts/receive-release.sh` is the only command the pipeline's SSH key may run. Install it outside the checkout and bind it in `authorized_keys` with `restrict,command="..."`. It reads a bundle with the image digests and built console from standard input, refuses a commit that is not on `main`, writes the manifest and calls `deploy.sh`. The first release starts the pinned database and storage. Changing either image later needs the maintenance plan below.

## Deploy and rollback

Use Python 3.11+, curl, Docker Compose and a provisioned stack. Keep the Compose project, checkout path, database mount, credentials and edge configuration stable. Set RV_RELEASE_STATE to a private persistent directory outside the checkout, one per project. Never overlap backup and release. Before releasing, confirm a successful recovery drill, healthy monitoring, sufficient disk, trusted build provenance and locally cached previous images. First establish a baseline using the known working version. A first failure has no automatic fallback.

Supply a trusted JSON manifest with backend, edge, database and storage image references (each repository@sha256 followed by a colon and 64 lowercase hex digits), web (absolute immutable console directory), web_digest (output of `python3 deploy/scripts/release.py hash-web /absolute/path`) and models (empty object for the core stack). Keep manifests with their signed build evidence. Use the exact storage reference from compose.backend.yaml. Model releases remain blocked until private services and model digests can be checked. Database or storage image changes require a separate maintenance plan.

Run `deploy/scripts/deploy.sh /absolute/release.json`. It pulls pinned images, checks the running base and migration history, applies pending migrations with intake stopped, then waits for API, worker and Caddy in turn and checks HTTPS readiness and the actual console bundle. A failed application rollout retries the last good release only with unchanged migration history. For a manual rollback run `deploy/scripts/rollback.sh`. Keep both console trees and images until the next verified release. RV_RELEASE_OFFLINE=1 is for cached disposable rehearsals only.

Stop on any error. If pending remains, freeze writes, compare history.json and pending to the running digests and database migration ledger, and preserve both records. For a partial migration or schema drift repair forward under review, then establish a fresh verified baseline in a new state directory. Never erase a migration or bypass the pending marker. If only inference is down, follow the degraded service instructions below.

Rehearse on an isolated stack with two compatible bundles. Deploy each, roll back, verify the first HTML, then deploy an invalid index without the root element and verify automatic recovery. Confirm a new migration blocks rollback. Run `python3 -m unittest discover -s deploy/tests -p test_release.py` for manifest, smoke failure, migration interruption and drift checks.

## When the AI services are down

The rest of RescueVision keeps working: reports, alerts, routing and SOS do not depend on AI. The UI shows "AI unavailable" on affected views; queued analysis resumes when the service returns (B10).

## Console and TLS

Build with `VITE_STORAGE_ORIGIN=https://localhost:8443 pnpm --filter web build` in frontend after a frozen install. Set RV_WEB_ROOT to the absolute frontend/apps/web/dist directory and RV_CONSOLE_ORIGIN to https://localhost:8443. Standalone Caddy requires an explicit RV_TLS_MODE. Only HTTP integration fixtures set plain. The Compose default RV_TLS_MODE=local uses Caddy's private CA. Use `deploy/tests/console.sh` to verify the certificate, page headers, SPA navigation, private routes and readiness without changing system trust. RV_CADDY_DATA contains private key material. Never publish this directory.

For a production release set RV_TLS_MODE=public, RV_EDGE_ADDRESS to the DNS hostname and RV_HTTP_PORT and RV_HTTPS_PORT to 80 and 443. Adjust the loopback bind address only on the target host with approval. Use that HTTPS origin for the console and storage settings. Caddy obtains its certificate via ACME. Only HTML navigations fall back to the SPA. API, storage and asset misses remain errors. The console permits same-origin scripts and connections, inline styles for map rendering and blob workers. API and storage retain a restrictive policy.

## API edge

`deploy/Caddyfile` is the API host configuration. Set RV_EDGE_ADDRESS to the deployment hostname for automatic HTTPS. RV_API_UPSTREAM defaults to api:8000. Bind only Caddy publicly. Configure RV_TRUSTED_PROXIES in the API for the proxy's private address and keep Uvicorn access logs off. The application handles explicit CORS origins. Raw HTTP access logs are discarded and HTTP runtime logs are excluded from the default sink because request URLs may include precise coordinates. Keep route-level counters and redacted application logs for operations.

The edge regression runs the same file with loopback HTTP and a test-only upstream. Verify production DNS and certificate issuance separately. See the recovery drill above for the backup destination.

## Signed objects

Use one public HTTPS origin for the console and all browser-facing object URLs. Set these values together before building the clients and starting the services.

| Consumer | Setting | Example |
|---|---|---|
| Caddy | RV_EDGE_ADDRESS | console.example.org |
| API signer | RV_CONSOLE_ORIGIN | https://console.example.org |

## Utility power-state feed (OD-37)

The signed power-state endpoint (`POST /api/v1/integrations/utility/power-states`) refuses every request by default until an operator secret is provisioned.

1. Create the secret file `rv_utility_feed_keys` (mounted in the API secrets directory or set via `RV_UTILITY_FEED_KEYS`) containing a JSON object mapping each operator `key_id` (`^[a-z0-9][a-z0-9_-]{0,63}$`) to an HMAC-SHA256 secret of at least 32 characters. Never store operator secrets in the database.
2. As the database owner, register the operator and the specific `infrastructure_assets` rows it is authorized to update:
   ```sql
   INSERT INTO platform.utility_operators (key_id, name) VALUES ('cairo-grid-1', 'Cairo Grid');
   INSERT INTO platform.utility_operator_assets (key_id, asset_id) VALUES ('cairo-grid-1', '<asset-uuid>');
   ```
3. Operators sign each request with `RV-Signature: keyId=<id>,t=<unix>,v1=<hex HMAC-SHA256 of "<t>.<raw body>">`. Signatures expire after 300 seconds and replays are rejected via `platform.utility_feed_replays` (cleaned up by the worker after 10 minutes). To revoke an operator, set `is_active = false` in `platform.utility_operators` and remove its key from `rv_utility_feed_keys`.

## Incident scope rollout (I1–I3)

Individual incident access starts in compatibility mode until the owner switches it on:
1. Run `SELECT * FROM platform.preview_incident_scope_gaps();` as the database owner to list any active responders who still lack an explicit grant.
2. Import initial grants with `SELECT platform.import_incident_roster('<json-array>', '<actor-uuid>');`.
3. Activate enforcement once gaps are zero: `SELECT platform.activate_incident_scope('<owner-name>');`. Activation is one-way and never runs automatically.

## Data retention purge (OD-35)

`RV_RETENTION_PURGE_ENABLED` defaults to `false`, so starting the worker against existing local or staging data deletes nothing. Set `RV_RETENTION_PURGE_ENABLED=true` on the worker only when scheduled OD-35 deletion is intentionally enabled (positions/position events 31 days after incident close, citizen requests and queued media 90 days after close, one-time codes and expired sessions 7 days; `audit_log` retained).
| Web build | VITE_STORAGE_ORIGIN | https://console.example.org |
| Mobile build | EXPO_PUBLIC_STORAGE_ORIGIN | https://console.example.org |
| Caddy | RV_STORAGE_UPSTREAM | seaweedfs:8333 |
| API and worker | RV_S3_ENDPOINT_URL | http://seaweedfs:8333 |
| Caddy, API and worker | RV_S3_BUCKET | rescuevision |

From `frontend/`, run `VITE_STORAGE_ORIGIN="${RV_CONSOLE_ORIGIN:?Set RV_CONSOLE_ORIGIN}" pnpm --filter web build` before hashing the web directory. Production builds require a canonical HTTPS origin without credentials, a path, trailing slash, query or fragment. Use the public console address, never the internal storage endpoint. The release script verifies and mounts prebuilt files. Changing the runtime environment cannot repair an existing bundle. Rebuild it and update the manifest digest if the origin changes.

Use a dedicated private bucket. Configure SeaweedFS to require S3 authentication and provision the bucket before starting the API. Never use the unauthenticated storage development defaults behind the edge. Keep storage ports private. No storage CORS configuration is needed. The proxy passes the original Host, object path and signed query unchanged, strips cookies and Authorization and discards access logs. Only signed GET, HEAD and PUT requests match. The storage service checks the signature and expiry. The edge accepts up to 100 MiB for a single PUT and the API issues 8 MiB multipart parts above that threshold. The API body limit stays at 1 MiB.

Smoke test a real capture from the HTTPS console. Verify that each PUT shares the console origin, returns an ETag, completes and reaches ACCEPTED. Check a permitted download, a refused method and a missing path. Never record signed URLs. If rolling back, keep the previous compatible edge and application release together and issue new URLs for pending uploads.

## Public basemap

The production command `VITE_STORAGE_ORIGIN=https://rescuevision.app pnpm --filter web build` installs the [Cairo map release](https://github.com/AliOmarAbdelhady/RescueVision/releases/tag/cairo-basemap-20261220) before the server hashes the console. `frontend/tooling/scripts/public-map.ts` verifies each file against its SHA-256 digest in `cairo-20261220.json`. A failed download or mismatched checksum stops the build. Git contains only the manifest. Keep the map, ten Noto Sans Regular glyph ranges and the OFL license together. To update the basemap, publish a new asset version, review the new file hashes and update the script and manifest in the same PR. The local demo uses its separate cache.

The public extract contains the Cairo area only, with zoom levels 0 through 15. It excludes the second exercise, private imagery and all incident records. Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), via Protomaps with Natural Earth. The font license ships at `/NotoSans-OFL.txt`.

For other origins, install an approved public PMTiles v3 archive at `$RV_WEB_ROOT/maps/basemap.pmtiles` before hashing the console release. The web console draws PNG, JPEG or vector tiles; the phone app needs vector tiles with the Protomaps layers. Street names in the phone app also need label glyphs at `$RV_WEB_ROOT/maps/fonts/Noto Sans Regular/<range>.pbf`; without them the map shows no names. Include attribution in the map client. Never place private imagery, incident overlays or credentials in the web tree. Caddy serves GET and HEAD at `/maps/basemap.pmtiles` with byte ranges, and the glyph files under `/maps/fonts/`. Missing archives and other map paths return 404 even on HTML navigation. Without a licensed archive leave the path absent. Run `deploy/tests/basemap.sh` against the local TLS stack with the approved file to check range handling, tile type and refusals.

For a complete stack with fictional data on one computer, see [DEMO.md](DEMO.md).

## Public files

The site also serves the film, the slides, the report and the Android app. They are made on the server from the released commit, so the page always shows what is in the repository. Nobody uploads them by hand.

| Address | What | Made from |
|---|---|---|
| `/about` | the show: film, slides, QR code, then the demo, the app and the files | `docs/presentation/` |
| `/start` | one-tap demo sign-in, the app and the downloads (the QR code opens it) | the web console |
| `/get/index.json` | the newest version of each file | `deploy/scripts/publish.sh` |
| `/get/film/`, `/get/slides/`, `/get/report/` | the film in four sizes, slide pictures, the original files and PDFs | `deploy/scripts/media.py` |
| `/get/android/` | the signed APK | `deploy/scripts/build-app.sh` |
| `/get/updates` | over-the-air updates for installed apps | `deploy/scripts/update-manifest.mjs` |
| `/demo/` | the public demo | [DEMO.md](DEMO.md#the-public-demo) |

A finished release changes `state/history.json`. `rv-publish.path` sees that and runs `publish.sh`, which rebuilds only the parts whose source changed. A part that fails keeps its published version. New slides appear a few minutes after a release; a new film or a new APK can take an hour or more. Look at the result with `journalctl -u rv-publish`, and run one part again with `deploy/scripts/publish.sh media` (or `app`, or `demo`).

Install once on the server, after `provision-host.sh`:

```sh
grep -q RV_MEDIA_ROOT /opt/rescuevision/stack.env || echo RV_MEDIA_ROOT=/opt/rescuevision/media >> /opt/rescuevision/stack.env
install -d /opt/rescuevision/media
install -m 644 deploy/systemd/rv-* /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now rv-publish.path rv-demo-reset.timer
```

One build runs at a time, because the film and the app each need several gigabytes of memory. Never start a second `publish.sh` with another `RV_PUBLISH_WORK` while one is running.

### The film and the slides

- **Film.** The 2K file is too large for Git. It is attached to a GitHub release of this repository, and `docs/presentation/film.json` holds its address and SHA-256 checksum. The server streams the original without compressing it again, plus 1080p, 720p and 480p for slower connections. To change the film: `gh release create film-<date> RescueVision-Film.mp4 --latest=false`, then put the new address and `shasum -a 256` in `film.json`.
- **Slides.** The pictures come from the PPTX. `media.py` also reads what PowerPoint's Morph moves: a picture whose name starts with `!!` and that is on two slides in a row. The browser moves it for the time set in the deck and fades the rest. Other animation types are not played, so check the page after adding one.

- **On the device.** `/about` saves the 2K film, every slide, the PPTX and the page itself in the browser (`packages/api/src/keep.ts`), and a service worker (`worker.ts`) plays them from there, also without internet. On a computer the landing page already starts this. The film begins in 720p and is 2K from the first picture once it is saved. A phone on mobile data, or a browser set to save data, only streams.
- **Far viewers.** `provision-host.sh` turns on BBR, because the default settings of Linux are slow over a long distance.

### The Android app

The published app is connected to the public demo, not to the real service. A change in JavaScript, text or pictures reaches installed phones over the air: the app downloads it when it opens and offers to restart. A change in native code (a new native package, a permission, an Expo upgrade) changes the fingerprint, so people must install the new APK from `/start`. The build decides which of the two it is.

The signing key is made on the first build in `/opt/rescuevision/secrets/android`. Android accepts an update only from the same key, so keep a private copy of `release.jks` and `password`. Without them everyone must uninstall the app before installing a newer one.

The iPhone app needs an Apple developer account and is not published yet. `/start` tells iPhone users to use the website.

## Operational sampling

On the Linux host run `python3 deploy/scripts/monitor.py` every minute under a supervisor with a 50 second timeout. Use the Compose environment, mounted RV_BACKUP_DIR and RV_DOCKER_ROOT if Docker data is outside /var/lib/docker. Graph the numeric JSON metrics. Forward only alert names to the on-call channel. Page on nonzero exit or two missed samples. Exit 1 means a threshold was reached, 2 includes a missing worker heartbeat and 3 means collection failed. Keep monitor logs under the host journal quota. Compose limits each service to three 10 MB logs.

Starting thresholds are in LIMITS. The sample uses the latest 10,000 API log lines in 60 seconds. Request latency excludes event streams and catch-up. SSE lag measures the oldest post-connect event per page at framing time, excluding historical replay and client network delay. Zero observations do not prove availability. Track errors and listener failures alongside p95. CPU uses a one-second sample, memory uses available RAM, disk uses the busiest of root, storage and Docker. Check the mount and remote backup independently.

Run `deploy/scripts/uptime.sh` every minute from a separate network with RV_CONSOLE_ORIGIN set to the HTTPS origin. Alert independently on failure or missed probes. Test with `python3 -m unittest discover -s deploy/tests -p test_monitor.py`. On a disposable Linux stack point RV_BACKUP_DIR at an empty directory, stop the worker for over 60 seconds, then stop the API. Expect backup_s, worker_missing and external readiness failures respectively. Restore the original settings and services and verify recovery before enabling notifications.
