#!/usr/bin/env bash
# Check the public files and the public demo on a running site (docs/DEPLOY.md, "Public files").
#   deploy/tests/public.sh [origin]     default: https://rescuevision.app
# It signs in to the demo as fictional people and changes nothing. Extra curl options go in RV_CURL.
set -euo pipefail
origin=${1:-https://rescuevision.app}
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
read -ra extra <<< "${RV_CURL:-}"
failed=0

ask() { curl -q -sS --max-time 30 "${extra[@]+"${extra[@]}"}" "$@"; }
code() { ask -o /dev/null -w '%{http_code}' "$@"; }
want() { if [[ $2 == "$3" ]]; then echo "ok    $1"; else echo "FAIL  $1: expected $2, got $3"; failed=1; fi; }
send() { local url=$1; shift; code -X POST -H 'Content-Type: application/json' "$@" "$origin$url"; }
fact() { python3 -c 'import json, sys
value = json.load(open(sys.argv[1]))
for key in sys.argv[2].split("."): value = value.get(key, {})
print(value or "")' "$tmp/index" "$1"; }

for page in about start demo/; do want "/$page opens" 200 "$(code -H 'Accept: text/html' "$origin/$page")"; done

want "file list" 200 "$(code "$origin/get/index.json")"
ask -f "$origin/get/index.json" > "$tmp/index" 2> /dev/null || echo "{}" > "$tmp/index"
for file in film.stream film.url film.poster slides.url slides.pdf report.url report.pdf android.url; do
  path=$(fact "$file")
  want "$file" 206 "$(if [[ -n $path ]]; then code -r 0-99 "$origin$path"; else echo missing; fi)"
done
kept() { ask -o /dev/null -D - "$@" | tr -d '\r' | sed -n 's/^cache-control: //Ip'; }
want "phones keep the film" "public, max-age=31536000, immutable" "$(kept "$origin$(fact film.stream)")"
want "phones ask for the newest list" no-store "$(kept "$origin/get/index.json")"
want "missing files are not kept" "" "$(kept "$origin/get/film/absent/absent.m4s")"
want "the console page is not kept" no-store "$(kept -H 'Accept: text/html' "$origin/start")"
want "last slide" 200 "$(code "$origin$(fact slides.base)/$(fact slides.count).webp")"
want "hidden file" 404 "$(code "$origin/get/.index.new")"
want "unknown file" 404 "$(code -H 'Accept: text/html' "$origin/get/absent")"
want "no update for an unknown build" 204 "$(code -H 'Expo-Platform: android' \
  -H "Expo-Runtime-Version: $(printf 'a%.0s' {1..40})" "$origin/get/updates")"

want "one-tap sign-in" 200 "$(send /demo/api/v1/demo/enter -c "$tmp/jar" -d '{"person":"ems","client_type":"WEB"}')"
want "demo cookie has its own name" 1 "$(grep -c '__Host-rv_demo' "$tmp/jar" || true)"
want "signed in to the demo" 200 "$(code -b "$tmp/jar" "$origin/demo/api/v1/me")"
want "demo session is refused by the real service" 401 "$(code -b "$tmp/jar" "$origin/api/v1/me")"
sed 's/__Host-rv_demo/__Host-rv_session/' "$tmp/jar" > "$tmp/renamed"
want "also under the real cookie name" 401 "$(code -b "$tmp/renamed" "$origin/api/v1/me")"
want "nobody else can be chosen" 422 "$(send /demo/api/v1/demo/enter -d '{"person":"admin@gov.demo","client_type":"WEB"}')"
want "password sign-in is closed" 403 "$(send /demo/api/v1/auth/login -d '{}')"
want "shared accounts cannot be changed" 403 "$(code -X PATCH -b "$tmp/jar" -H 'Content-Type: application/json' -d '{}' "$origin/demo/api/v1/me")"
want "no one-tap sign-in on the real service" 404 "$(send /api/v1/demo/enter -d '{"person":"ems","client_type":"WEB"}')"
exit "$failed"
