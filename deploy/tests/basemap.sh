#!/usr/bin/env bash
# Run with an approved PMTiles v3 archive in the disposable console bundle.
set -euo pipefail
ca="${RV_CADDY_DATA:?}/caddy/pki/authorities/local/root.crt"
origin="https://localhost:${RV_HTTPS_PORT:-8443}/maps"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
get() {
  curl -qsS --cacert "$ca" -H 'Accept: text/html' -o "$tmp/body" -w '%{http_code}' "$@"
}
test "$(get -r 0-7 "$origin/basemap.pmtiles")" = 206
printf 'PMTiles\003' | cmp - "$tmp/body"
test "$(get -r 99-99 "$origin/basemap.pmtiles")" = 206
case "$(od -An -tu1 "$tmp/body" | tr -d ' ')" in
  1|2|3) ;; # vector, PNG or JPEG
  *) echo "Unsupported PMTiles tile type" >&2; exit 1 ;;
esac
test "$(get "$origin/fonts/missing.txt")" = 404
test "$(get "$origin/fonts/Missing/0-255.pbf")" = 404
test "$(get "$origin/missing.pmtiles")" = 404
test "$(get -X POST "$origin/basemap.pmtiles")" = 404
