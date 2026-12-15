# Staff sign-in

Set EXPO_PUBLIC_API_URL to the HTTPS API origin without a path or trailing slash
before building the development client. Missing configuration blocks sign-in.
Rebuild the native app after adding SecureStore.

The credentials adapter stores a single pair in the staff namespace using
device-only keychain accessibility. The shared session serializes writes,
rotates once for simultaneous reads, and rejects old responses after logout.
The profile is checked on start, foreground and explicit refresh. Remote
sign-out failure is reported even after local credential removal.

Run `pnpm --filter @rescuevision/api test` and `pnpm --filter mobile test`
from frontend. Exercise foreground, relaunch, rotation and account switching
on an installed client before deployment.
