#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
adapt() {
  docker run --rm --network none -v "$PWD/Caddyfile:/etc/caddy/Caddyfile:ro" "$@" \
    "${RV_CADDY_IMAGE:?}" caddy adapt --config /etc/caddy/Caddyfile
}
# Missing mode must fail even if an HTTP address was supplied.
if adapt -e RV_EDGE_ADDRESS=http://:8080 >/dev/null; then
  echo "Accepted an unset TLS mode" >&2
  exit 1
fi
adapt -e RV_EDGE_ADDRESS=http://:8080 -e RV_TLS_MODE=plain >/dev/null
adapt -e RV_EDGE_ADDRESS=https://localhost:8443 -e RV_TLS_MODE=local | grep -q '"module":"internal"'
adapt -e RV_EDGE_ADDRESS=console.example.org -e RV_TLS_MODE=public | grep -q '"module":"acme"'
