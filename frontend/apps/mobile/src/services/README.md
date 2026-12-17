# services (mobile)

Every native module wrapped behind an interface, imported by features as
`LocationService.start()` etc. — never `expo-location` directly.

- `LocationService` — foreground/background location, accuracy settings
- `PermissionsService` — unified permission prompts & status
- `StorageService` — secure token + settings persistence
- `CameraService` — capture, compression
- `BackgroundTaskService` — background fetch / task registration

This isolation keeps features unit-testable with mocked services and confines any
native-module swap to exactly one file.

## Outbox

`openOutbox()` opens the device SQLite queue for field commands and runs its
schema migration. The queue rules (validation, seven-day expiry, FIFO lanes
with SOS on its own lane, replay with the original key and body, review
states) live in `outbox()` in `@rescuevision/api`, tested against real SQLite.

The signed-in field screen shares one migrated device queue per process.
A foreground action can request one location fix. Manual coordinates and
accuracy are available if permission or the sensor is unavailable. No
background location is requested. Rebuild the Expo development client after
installing the location and crypto modules.

The SOS sender claims one due item at a time on foreground entry or retry.
A send that outlives the lease is aborted and remains unconfirmed with its
original key. Local receipt status and the paginated INC-27 response are
separate. Explicit sign-out checks for pending work, requires confirmation
before dropping it and purges only the current actor. A revoked session
pauses replay. The previous actor's queue is never passed to the next user.

After a successful profile read, SecureStore also holds the verified actor
UUID with that credential pair. If startup cannot reach the profile endpoint,
the UUID permits only the pending-count and explicit sign-out purge for that
actor. It never enables navigation, viewing saved work or replay. Older pairs
without an actor need a successful profile read before that cleanup is available.

### Staff device registration (ID-12 and ID-13)

Register only after an explicit request. Android creates an inbox channel before
requesting permission. Use the native APNs or FCM token once, with a fresh UUID.
Only the returned device ID joins the account in SecureStore. Remove it manually
or during explicit sign-out. Failure to remove still triggers session revocation
and reports an unconfirmed sign-out. A permission response arriving after leaving
the account is ignored. Re-register manually if the native token changes.

Rebuild the development client for expo-notifications. Provider credentials and
notification payloads are unpublished. Registration does not verify delivery.

### Mobile inbox (INC-30 and INC-31)

A fresh signed-in view loads the authenticated inbox. Foreground activation,
notification receipt and taps refetch it. No push field is used for navigation.
Open an incident only from a validated inbox row and fetch its current details
before showing them. A denied refresh hides previously loaded results. Marking
a notification read sends only its ID and has no effect on incident response.
Authored hazard text is always literal. Only exact catalogue matches for both notification kind and field are translated.

INC-18 saves one unresolved responder status command per actor and mission.
Retry it explicitly after rechecking the mission. The original path, key and
body survive restart. Progress and position requests cannot replay each other.
Cancellation is outside this allowlist. Only a receipt matching both mission
and requested status confirms the command. Review or expired rows require a
person to reconcile them before submitting a new decision.

INC-21 keeps the response and optional decline note in a versioned assignment
command. The actor, incident, mission and assignment must match at replay.
Unresolved decisions block later responses and progress on the same mission. A matching receipt clears
the stored body atomically. An interrupted attempt retains the original key.
Only a deliberate action may replay an answer. Recheck team leadership first.

### Staff verification

ID-01 challenges remain in the mounted staff view. A failed ID-02 proof
requires a fresh login. SecureStore receives only a server-issued session
pair. The actor-scoped queue still checks pending work on sign-out during
enrollment. Protected panels and queue draining stay off while setup is
required. Switching to the authenticator hides the setup key, proof and
recovery codes. Returning continues the same in-memory flow. Process restart
restores only the session and rechecks the profile. After saving the codes,
ID-08 must confirm the same actor and enabled MFA before field work resumes.

### Live SOS response

Selecting an incident starts the foreground stream without opening a route.
The route and SOS consumers share it. The last consumer leaving or the app
backgrounding aborts it. Reopening reconciles INC-27. Dispatch status comes
from that read, independently of the saved outbox receipt. Lost connectivity
shows stale. Denied scope hides the selected form and response.

### Field list retention

One FlatList owns the signed field screen. Mission and inbox rows use stable
IDs. The header keeps SOS and pending work accessible from the return control.
Missions, notifications, incident choices and SOS responses each keep two
pages in the mobile cache. Older rows leave the window as more pages load.
Return to the first page to revisit earlier results. An invalid continuation
resets the affected list. Foreground and notification taps return a shifted
inbox to the newest page. Signing out discards the actor's query cache.

### Optional SOS photo

Configure EXPO_PUBLIC_STORAGE_ORIGIN with the exact HTTPS origin of object
storage. The system file picker accepts a single JPEG, PNG or WebP of up to
15 MiB. The Expo adapter reads the bounded file in memory, deletes the iOS
temporary copy and leaves the original untouched. No photo bytes or signed
URLs enter SQLite. Rebuild the development client with expo-file-system.

Upload runs independently of the SOS send control. Explicitly include an
accepted photo before sending. A pending transfer never blocks sending
without a photo. Changing incidents, signing out or saving an SOS drops
the draft. The queue replays the frozen body including any selected media
ID. A refusal stays visible for review. There is no post-send attachment.

CS-11/14/15/17 commands share one insertion order per actor, incident and
case, including equal timestamps. Only the selected head can be sent.
A sending, unconfirmed, expired or review item blocks later changes until
reconciliation. Replay retains exact body and key. Confirm only the expected
case ID, with an event ID required for CS-17. SOS remains independent.

Each CS-09 responder report is independent. Persist its original body and
key before sending and scope selection and review by actor, incident and
local report ID. A different saved report never substitutes for the one
selected. Confirmation retains the new case ID and removes the payload.

### Encrypted field and citizen queue

Install a new Expo development build with the [SQLCipher plugin](https://docs.expo.dev/versions/latest/sdk/sqlite/#sqlcipher).
The device-only SecureStore entry belongs to this installation. The outbox
uses a private keyed connection, serializes transactions and refuses a
missing cipher, missing ready file, lost key or conflicting queue. Do not
clear storage, reset the key, log SQL or install a plaintext build over a
migrated device. Preserve the installation for assisted recovery.

On first upgrade the encrypted file receives all rows in insertion order.
Before retiring the old file the app closes and reopens the keyed database,
checks integrity and compares every column and insertion order in both
directions. Only after verification does it delete the legacy database
and recover interrupted sending leases. A failed comparison leaves both
files in place. SQLCipher supports [attaching a plaintext database](https://www.zetetic.net/sqlcipher/sqlcipher-api/#attach).

Native verification remains pending on iOS and Android. With synthetic
actors, interrupt before and after copy, reopen, verification and retirement.
Check that unkeyed reads cannot open the new file and that every actor's
pending IDs, keys, bytes and ordering survive restart. Test revocation and
key loss on separate disposable installations. The Node tests simulate
cipher availability and exercise SQLite recovery, not cryptography. Roll
back only before migration. After migration, deploy a compatible keyed
build that preserves the queue.

If SQLite cannot supply its directory, startup stops before creating a
key or database. Retry after native storage becomes available.

The disk restart test closes every connection while both a field report
and a citizen request are sending. Reopening must recover both as
unconfirmed. The wrong incident, lane or proof cannot claim either row.
The next claim retains the original bytes and idempotency key and increments
the attempt count. Repeat this interruption on each native build.
