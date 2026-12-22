#!/usr/bin/env bash
# The public demo on the server. See docs/DEMO.md, "The public demo".
#
#   public.sh release   follow the released version; does nothing when nothing changed
#   public.sh reset     erase what visitors did and load fresh data (about two minutes)
#   public.sh stack ... pass a command to docker compose (for example: stack logs api)
#
# Fictional data only. Its database, storage and secrets are in /opt/rescuevision/demo.
set -euo pipefail
root=$(cd "$(dirname "$0")/../.." && pwd)
base=${RV_HOME:-/opt/rescuevision}
home=$base/demo
link=${RV_DEMO_LINK:-rescuevision_demo}
export RV_CONSOLE_ORIGIN=${RV_CONSOLE_ORIGIN:-https://rescuevision.app}
export RV_SECRET_ROOT=$home/secrets RV_STORAGE_DATA=$home/storage RV_S3_BUCKET=rvdemo RV_DEMO_LINK=$link
# Caddy is not started here; compose still checks its settings.
export RV_WEB_ROOT=$home/unused RV_CADDY_DATA=$home/unused RV_CADDY_IMAGE=unused

image() { python3 -c 'import json, sys; print(json.load(open(sys.argv[1]))["current"][sys.argv[2]])' "$base/state/history.json" "$1"; }
RV_BACKEND_IMAGE=${RV_BACKEND_IMAGE:-$(image backend)}
RV_DATABASE_IMAGE=${RV_DATABASE_IMAGE:-$(image database)}
export RV_BACKEND_IMAGE RV_DATABASE_IMAGE

prepare() {
  RV_HOME=$home "$root/deploy/scripts/provision-host.sh" "${RV_CONSOLE_ORIGIN#https://}" > /dev/null
  [[ -s $home/loader ]] || (umask 077; openssl rand -hex 32 | tr -d '\n' > "$home/loader")
  DEMO_LOADER=$(< "$home/loader")
  # Only the site's Caddy may say which address a visitor has.
  RV_TRUSTED_PROXIES=$(docker network inspect "$link" --format '[{{range $i, $c := .IPAM.Config}}{{if $i}},{{end}}"{{$c.Subnet}}"{{end}}]')
  export DEMO_LOADER RV_TRUSTED_PROXIES
}

stack() { docker compose -p rescuevision-public -f "$root/deploy/compose.yaml" -f "$root/deploy/demo/public.yaml" "$@"; }

# Compose would also announce the names "api" and "seaweedfs" on the shared network, and
# the site's Caddy uses those for the real service. Join by hand, with demo names only.
join() {
  local pair container
  for pair in api:demo-api seaweedfs:demo-storage; do
    container=$(stack ps -q "${pair%:*}")
    [[ -n $container ]] || continue
    docker network disconnect "$link" "$container" 2> /dev/null || true
    docker network connect --alias "${pair#*:}" "$link" "$container"
  done
}

inside() {
  docker run --rm --network rescuevision-public_private --user 0 --memory 1g \
    -v "$root/deploy/demo:/demo:ro" -v "$home/cache:/cache:ro" -v "$home/secrets:/secrets:ro" \
    -e DEMO_S3=http://seaweedfs:8333 -e RV_S3_BUCKET -e DEMO_LOADER -e PYTHONDONTWRITEBYTECODE=1 \
    "$RV_BACKEND_IMAGE" python "/demo/$1"
}

version() {
  { echo "$RV_BACKEND_IMAGE $RV_DATABASE_IMAGE $link"
    git -C "$root" rev-parse HEAD:database HEAD:deploy/demo HEAD:deploy/compose.yaml HEAD:deploy/compose.backend.yaml
  } | sha256sum | cut -c1-40
}

reset() {
  local name
  for name in cairo_{roads,vector}.json kmaras_{before,after}.png kmaras_buildings.json; do
    [[ -f $home/cache/$name ]] || { echo "Missing $home/cache/$name (docs/DEMO.md)" >&2; exit 1; }
  done
  rm -f "$home/version"
  stack down --volumes --remove-orphans
  rm -rf "${home:?}/storage"
  install -d -m 700 -o 10001 -g 10001 "$home/storage"
  stack up -d --wait db seaweedfs api worker
  join
  inside seed.py
  inside play.py
  stack up -d crews
  version > "$home/version"
}

mkdir -p "$home"
exec 9> "$home/lock"
case ${1:-} in
  release)
    flock 9
    prepare
    if [[ -f $home/version && $(< "$home/version") == "$(version)" ]]; then echo "demo: unchanged"; join; else reset; fi ;;
  reset) flock 9; prepare; reset ;;
  stack) prepare; shift; stack "$@"; [[ ${1:-} != up && ${1:-} != restart ]] || join ;;
  *) sed -n '2,8s/^# \{0,1\}//p' "$0"; exit 1 ;;
esac
