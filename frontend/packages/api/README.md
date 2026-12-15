# Shared gateway

Run `pnpm generate:api` from frontend after a merged contract update.
The generator reads ../contracts offline. Commit generated files, then run
`pnpm test` to regenerate in a temporary directory and compare every output.

Create a gateway per principal and discard it on sign-out. Web supplies the
console origin and the browser transport. Mobile supplies its authorized API
origin, bearer reader and transport. Never put a token in a query key. Use
the typed hooks in screens. Explicitly invalidate affected keys after a
confirmed command. No operation is retried by the transport.

Use ApiError.key for bilingual messages and validationFor for form errors.
Treat an unknown response as a failure. A duplicate in flight is rejected
locally. An expired key needs human reconciliation. The throttle retains
Retry-After plus jitter and keeps SOS separate. No client-side pause counts
as a receipt.
