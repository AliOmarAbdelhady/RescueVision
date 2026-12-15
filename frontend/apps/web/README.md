# Web console

Run `pnpm dev:web` from frontend. For authenticated use, serve the Vite
distribution through Caddy on the console origin. Browser login and writes
depend on the browser sending the correct origin and same-site headers.
No development proxy or browser storage credentials are used.

The account screen restores the session through GET /api/v1/me. Paste
invitation and reset codes into the form. They stay out of URLs and
query keys. A password change clears the profile. If remote logout fails,
the screen clears local data and warns that the server session may persist.

Account requests use the generated client in packages/api. Tests cover both
interface languages, account denial, validation and cookie transport options.
Run `make check-ui` at the repository root.

The map slot follows the dashboard preset. Switch between zones and roads
when both are available. Choose an area in Road segments before drawing its
loaded pages. Dashed lines match the server closed-only filter. Solid lines
do not assert safe travel. The road list remains usable without WebGL or when
geometry exceeds the map budget. Selection works from either representation.
