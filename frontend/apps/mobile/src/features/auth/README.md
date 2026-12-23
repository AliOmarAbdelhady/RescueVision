# Staff sign-in

Set EXPO_PUBLIC_API_URL to the HTTPS API origin without a path or trailing slash
before building the development client. Missing configuration blocks sign-in.
An address that ends in /demo builds the demo app: one tap opens a session as a
fictional person, and the password and phone forms are not shown.
Rebuild the native app after adding SecureStore.

The credentials adapter stores a single pair in the staff namespace using
device-only keychain accessibility. The shared session serializes writes,
rotates once for simultaneous reads, and rejects old responses after logout.
The profile is checked on start, foreground and explicit refresh. Remote
sign-out failure is reported even after local credential removal.

The second step uses CodeEntry. A challenge allows one try, so a refused code
returns to an empty sign-in form with the reason shown. `Passage` wraps the
page before and the page after a right code. After adding a class to
packages/ui, restart Metro with `--clear`: a cached stylesheet lacks it.

Run `pnpm --filter @rescuevision/api test` and `pnpm --filter mobile test`
from frontend. Exercise foreground, relaunch, rotation and account switching
on an installed client before deployment.

Open Citizen services from the signed-out staff form. The /citizen route has
its own session and device-only SecureStore key. It reads no staff profile,
queue, notification tap or route parameters. Phone and SMS code stay out of
storage. Returning to the foreground rechecks the citizen account. Sign out
before returning to staff sign-in. A production SMS adapter and OD-09 new
account approval remain external dependencies.

The device stores a random queue namespace alongside each verified citizen
session in one SecureStore entry. The same proof can recover its own SQLite
requests after restart. Expiry strips the credentials and preserves only the
namespace when work remains. No new proof can adopt those requests. Confirm
removal before deleting pending work, or leave without discarding it.

My help requests uses CIT-09 and CIT-10 with a fresh, two-page query cache
for the current proof. The list is refreshed when re-entering from the
background. Check a single request to read its latest outcome. Received
does not imply assignment or dispatch. A rejection may have no reason.
A validated detail replaces the matching summary in the current proof's
cached pages. Collapsing the detail preserves the latest outcome without
marking other rows as refreshed.

Request help accepts a single foreground fix or manually entered coordinates
and accuracy. The person selects a help category and can include a count
and description. Save CIT-08 to SQLite before sending. Reopen Request help
to inspect and retry an unconfirmed submission under the same proof. Check
My help requests before removing a failed or expired copy. A receipt confirms
submission only. Photos are a separate step.
A system location prompt can make the app inactive. Hide and disable the
in-memory form until the same proof passes foreground revalidation. A new
proof, denial or session expiry discards the draft.

The optional citizen photo uses CIT-06, CIT-07 and CIT-24 with the same
origin checks, native file picker and status polling as staff uploads.
Choose one JPEG, PNG or WebP up to 15 MiB. If the picker returns during
reauthorization, continue the upload after the account is verified. Only
an explicitly included ACCEPTED result enters the saved request. Sending
before acceptance leaves the photo out. Draft bytes are memory-only.

The enrollment regression holds the profile refresh open. Both protected
lists must remain unmounted until it resolves. The test then waits for
the empty inbox and mission results and checks the corresponding requests.

The signed-in field header counts queued, sending, unconfirmed and review
items for the current actor across all lanes. The local SQLite count runs
offline, refreshes on resume and after field work, and disappears on a
storage failure. A count of zero does not establish delivery of an SOS.
Only its receipt confirms delivery.

## Optional biometric sign-in

Install dependencies from the frontend workspace. In apps/mobile, configure
EXPO_PUBLIC_API_URL for the reachable HTTPS service and rebuild the native
development client with `pnpm exec expo run:ios`. Expo Go cannot exercise
this Face ID flow. In Simulator choose Features > Face ID > Enrolled. Sign
in with staff credentials and any requested code, or verify an existing
citizen phone number. Select the biometric option on the account panel.
Use Features > Face ID > Matching Face when prompted, terminate the app,
then reopen and match again. A saved staff session takes precedence at
startup. Otherwise a protected citizen session opens citizen services.

The protected SecureStore entry holds an AES-GCM key. The existing device-only
session slot holds ciphertext and, for citizens, the queue namespace needed
to recover pending work. Rotation uses the in-memory key until process exit
or local logout. The native protected key read supplies the launch prompt.
A second independent LocalAuthentication prompt cannot authorize that read.
LocalAuthentication checks enrollment, confirms iOS setup and offers OS
device authentication after cancellation or lockout. Device authentication
can clear a lockout. The protected key still requires the enrolled biometric.

Try Non-matching Face and cancel. Use password or SMS instead to remove
the saved login and authenticate again. Changing enrollment invalidates the
key. Turning biometric sign-in off keeps the current session in memory only
until exit. Sign-out clears both entries except for the existing pending
citizen queue warning. Neither unlock nor local fallback extends server
expiry. Verify refresh, expiry, removal and lockout on physical devices.
