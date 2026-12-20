#!/usr/bin/env bash
# The only command the pipeline's SSH key may run (forced command in authorized_keys).
# stdin: a tar.gz with release.json, web/ and registry.json. It deploys one commit of main.
set -euo pipefail
umask 077
base="${RV_HOME:-/opt/rescuevision}"
app="$base/app"
work="$(mktemp -d "$base/incoming.XXXXXX")"
trap 'rm -rf "$work"' EXIT
exec 9> "$base/receive.lock"
flock -n 9 || { echo "another release is running" >&2; exit 1; }

head -c 209715200 > "$work/in.tgz"
mkdir "$work/in"
python3 - "$work/in.tgz" "$work/in" <<'PY'
import sys, tarfile
with tarfile.open(sys.argv[1], "r:gz") as bundle:
    bundle.extractall(sys.argv[2], filter="data")
PY
field() { python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))[sys.argv[2]])' "$1" "$2"; }
sha="$(field "$work/in/release.json" sha)"
[[ "$sha" =~ ^[0-9a-f]{40}$ ]] || { echo "invalid commit" >&2; exit 1; }
git -C "$app" fetch -q origin main
git -C "$app" merge-base --is-ancestor "$sha" origin/main || { echo "commit is not on main" >&2; exit 1; }

# A short-lived registry token, kept only for this run.
export DOCKER_CONFIG="$work/docker"
mkdir "$DOCKER_CONFIG"
field "$work/in/registry.json" token \
  | docker login ghcr.io -u "$(field "$work/in/registry.json" user)" --password-stdin > /dev/null 2>&1

web="$base/web/$sha"
if [[ ! -e "$web/index.html" ]]; then
  rm -rf "$web"
  mv "$work/in/web" "$web"
  chmod -R a+rX "$web"
fi
# The containers run as other users and read the migrations and scripts from here.
(umask 022; git -C "$app" checkout -q --detach "$sha")

manifest="$base/releases/$sha.json"
python3 - "$work/in/release.json" "$web" "$app" > "$manifest" <<'PY'
import json, sys
sys.path.insert(0, sys.argv[3] + "/deploy/scripts")
import release
from pathlib import Path
record = json.load(open(sys.argv[1]))
record.pop("sha")
record.update(web=sys.argv[2], web_digest=release.hash_web(Path(sys.argv[2])), models={})
release.validate(record)
print(json.dumps(record, indent=2))
PY
set -a
# shellcheck disable=SC1091
source "$base/stack.env"
set +a
if [[ ! -e "$RV_RELEASE_STATE/history.json" ]]; then
  # First release: start the pinned database and storage, which later releases never change.
  RV_BACKEND_IMAGE="$(field "$manifest" backend)" RV_CADDY_IMAGE="$(field "$manifest" edge)" \
  RV_DATABASE_IMAGE="$(field "$manifest" database)" RV_WEB_ROOT="$web" \
    docker compose -f "$app/deploy/compose.yaml" up -d --wait db seaweedfs
fi
"$app/deploy/scripts/deploy.sh" "$manifest"
echo "released $sha"
