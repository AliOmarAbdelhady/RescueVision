#!/usr/bin/env bash
# Local demo stack: fictional data, real services. See docs/DEMO.md.
#
#   demo.sh up            build what is missing, start the stack, load the demo data
#   demo.sh reset         erase the demo database and files, then load them again
#   demo.sh down          stop the stack (data is kept)
#   demo.sh code <phone>  print the last text message sent to a phone number
#   demo.sh stack ...     pass a command to docker compose (for example: stack logs api)
#
# Everything the demo writes outside the repository lives in RV_DEMO_HOME
# (default ~/.rescuevision-demo).
set -euo pipefail
root=$(cd "$(dirname "$0")/../.." && pwd)
export RV_DEMO_HOME=${RV_DEMO_HOME:-$HOME/.rescuevision-demo}
export RV_BACKEND_IMAGE=rescuevision/backend:demo RV_DATABASE_IMAGE=rv-db:demo RV_CADDY_IMAGE=rv-edge:demo
export RV_WEB_ROOT=$root/frontend/apps/web/dist RV_SECRET_ROOT=$RV_DEMO_HOME
export RV_CADDY_DATA=$RV_DEMO_HOME/caddy RV_STORAGE_DATA=$RV_DEMO_HOME/data
export RV_TRUSTED_PROXIES='[]' RV_CONSOLE_ORIGIN=https://localhost:8443
project=rescuevision-demo

stack() {
  docker compose -p "$project" -f "$root/deploy/compose.yaml" -f "$root/deploy/demo/overlay.yaml" "$@"
}

secret() { openssl rand -hex 32 | tr -d '\n'; }

# Random local secrets in the layout deploy/backend.md describes.
provision() {
  local home=$RV_DEMO_HOME name service access key password
  if [[ -f $home/db/password ]]; then return; fi
  mkdir -p "$home"/{db,api,worker,bucket,seaweedfs,caddy,data,inbox}
  chmod 700 "$home"
  chmod 777 "$home"/{caddy,data,inbox} # written by the container users
  for name in rv_s3_access_key_id rv_s3_secret_access_key rv_cursor_signing_key rv_session_token_pepper rv_otp_pepper; do
    secret > "$home/api/$name"
    cp "$home/api/$name" "$home/worker/$name"
  done
  secret > "$home/bucket/access"
  secret > "$home/bucket/secret"
  access=$(<"$home/api/rv_s3_access_key_id")
  key=$(<"$home/api/rv_s3_secret_access_key")
  cat > "$home/seaweedfs/s3.json" <<JSON
{"identities": [
  {"name": "runtime", "credentials": [{"accessKey": "$access", "secretKey": "$key"}],
   "actions": ["Read:rescuevision", "Write:rescuevision", "List:rescuevision", "Tagging:rescuevision"]},
  {"name": "bucket", "credentials": [{"accessKey": "$(<"$home/bucket/access")", "secretKey": "$(<"$home/bucket/secret")"}],
   "actions": ["Admin", "Read", "Write", "List"]}
]}
JSON
  for name in app:rv_api worker:rv_worker citizen:rv_citizen_api; do
    password=$(secret)
    printf %s "$password" > "$home/db/${name#*:}"
    for service in api worker; do
      printf %s "postgresql+asyncpg://${name#*:}:$password@db/rescuevision" > "$home/$service/rv_database_url_${name%:*}"
    done
  done
  secret > "$home/db/rv_bi"
  secret > "$home/db/password" # last: it marks the set as complete
}

# image <tag> <context> [dockerfile]: build only what this computer does not have yet.
image() {
  if docker image inspect "$1" >/dev/null 2>&1; then return; fi
  docker build -t "$1" ${3:+-f "$root/$3"} "$root/$2"
}

website() {
  (cd "$root/frontend/apps/web" && VITE_STORAGE_ORIGIN=$RV_CONSOLE_ORIGIN pnpm exec vite build)
  mkdir -p "$RV_WEB_ROOT/maps"
  cp "$RV_DEMO_HOME/cache/basemap.pmtiles" "$RV_WEB_ROOT/maps/basemap.pmtiles"
  # Street names on the field app's map.
  if [[ -d $RV_DEMO_HOME/cache/fonts ]]; then cp -R "$RV_DEMO_HOME/cache/fonts" "$RV_WEB_ROOT/maps/"; fi
}

# Run one demo script in the backend image, on the stack's private network.
inside() {
  docker run --rm --network "${project}_private" --user 0 \
    -v "$root/deploy/demo:/demo:ro" -v "$RV_DEMO_HOME/cache:/cache:ro" -v "$RV_DEMO_HOME:/secrets:ro" \
    -e DEMO_S3=http://seaweedfs:8333 -e PYTHONDONTWRITEBYTECODE=1 \
    "$RV_BACKEND_IMAGE" python "/demo/$1"
}

scene_files() {
  local name
  for name in basemap.pmtiles cairo_{roads,vector}.json kmaras_{before,after}.png kmaras_buildings.json; do
    if [[ ! -f $RV_DEMO_HOME/cache/$name ]]; then
      echo "Missing $RV_DEMO_HOME/cache/$name. docs/DEMO.md says how to get it." >&2
      exit 1
    fi
  done
}

load() {
  inside seed.py
  inside play.py
}

up() {
  scene_files
  provision
  image "$RV_BACKEND_IMAGE" backend
  image "$RV_DATABASE_IMAGE" deploy deploy/Postgres.Dockerfile
  image "$RV_CADDY_IMAGE" deploy deploy/Caddy.Dockerfile
  website
  stack up -d --wait
  if [[ $(stack exec -T db psql -U postgres -d rescuevision -Atc 'SELECT count(*) FROM incidents') == 0 ]]; then load; fi
  stack --profile crews up -d crews
  echo "Ready: $RV_CONSOLE_ORIGIN"
}

reset() {
  scene_files
  stack --profile crews down --volumes --remove-orphans
  # Demo files only: the secrets and the downloaded maps stay.
  rm -rf "${RV_DEMO_HOME:?}/data" "${RV_DEMO_HOME:?}/inbox"
  mkdir -p "$RV_DEMO_HOME"/{data,inbox}
  chmod 777 "$RV_DEMO_HOME"/{data,inbox}
  stack up -d --wait
  load
  stack --profile crews up -d crews
  echo "Ready: $RV_CONSOLE_ORIGIN"
}

code() {
  local message
  message=$RV_DEMO_HOME/inbox/$(printf %s "${1:?Give the phone number, for example +201000000001}" | openssl dgst -sha256 -r | cut -d' ' -f1)
  if [[ ! -f $message ]]; then echo 'No message for that number yet.' >&2; exit 1; fi
  cat "$message"
  echo
}

case ${1:-} in
  up) up ;;
  reset) reset ;;
  down) stack --profile crews down ;;
  code) code "${2:-}" ;;
  stack) shift; stack "$@" ;;
  *) sed -n '2,11s/^# \{0,1\}//p' "$0"; exit 1 ;;
esac
