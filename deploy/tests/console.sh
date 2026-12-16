#!/bin/sh
# Only run against the local Compose project. Trust this disposable CA explicitly.
set -eu
ca="${RV_CADDY_DATA:?}/caddy/pki/authorities/local/root.crt"
origin="https://localhost:${RV_HTTPS_PORT:-8443}"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
get() {
  curl --cacert "$ca" -sS -H 'Accept: text/html' "$@"
}
get -fD "$tmp/headers" "$origin/" >"$tmp/home"
grep -qi "^content-security-policy: .*script-src 'self'" "$tmp/headers"
test "$(grep -ic '^content-security-policy:' "$tmp/headers")" = 1
grep -q 'id="root"' "$tmp/home"
get -f "$origin/incidents/demo" >"$tmp/deep"
cmp "$tmp/home" "$tmp/deep"
for path in assets/absent.js api/v1/absent "${RV_S3_BUCKET:-rescuevision}/unsigned"; do
  test "$(get -o /dev/null -w '%{http_code}' "$origin/$path")" = 404
done
get -f "$origin/readyz" | grep -q '"status":"ready"'
