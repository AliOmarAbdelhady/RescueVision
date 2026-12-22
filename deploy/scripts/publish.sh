#!/usr/bin/env bash
# Publish the film, the slides, the report and the field app from this checkout, so the
# site always shows what is in the repository (docs/DEPLOY.md, "Public files").
# rv-publish.path starts it after every release. Each part is rebuilt only when its
# source changed, and a part that fails leaves the published one in place.
#   publish.sh [media|app|demo]...      default: all three
set -uo pipefail
umask 022
base=${RV_HOME:-/opt/rescuevision}
app=${RV_CHECKOUT:-$base/app}
media=${RV_MEDIA_ROOT:-$base/media}
work=${RV_PUBLISH_WORK:-$base/publish}
site=${RV_CONSOLE_ORIGIN:-https://rescuevision.app}
builder=reactnativecommunity/react-native-android@sha256:e817ea1959719c97c05adbc55348ebe21d286cec2caed1f18ad3c4b88c08cbf7
mkdir -p "$media" "$work"
exec 9> "$work/lock"
flock 9
commit=$(git -C "$app" rev-parse HEAD)

publish_media() {
  local image
  image=rv-media:$(sha256sum "$app/deploy/Media.Dockerfile" | cut -c1-16)
  docker image inspect "$image" > /dev/null 2>&1 ||
    docker build -q -t "$image" -f "$app/deploy/Media.Dockerfile" "$app/deploy" || return
  docker run --rm --network none --cpus 3 --memory 4g --user "$(id -u):$(id -g)" \
    -v "$app/docs:/docs:ro" -v "$app/deploy/scripts/media.py:/media.py:ro" -v "$media:/out" "$image" \
    python3 /media.py
}

publish_app() {
  local seen=$work/app.tree tree
  # The app is made of the frontend workspace and its build script, nothing else.
  tree=$(git -C "$app" rev-parse HEAD:frontend/apps/mobile HEAD:frontend/packages HEAD:frontend/pnpm-lock.yaml \
    HEAD:deploy/scripts/build-app.sh HEAD:deploy/scripts/update-manifest.mjs | sha256sum | cut -c1-40)
  if [[ -f $seen && $(< "$seen") == "$tree" ]]; then echo "app: unchanged"; return; fi
  signing_key || return
  mkdir -p "$work/app" "$media/android" "$media/updates"
  docker run --rm --cpus 3 --memory 6g --memory-swap 9g \
    -v "$app:/src:ro" -v "$work/app:/work" -v "$media:/out" -v "$base/secrets/android:/keys:ro" \
    -e RV_SITE="$site" -e RV_COMMIT="$commit" -e RV_VERSION_CODE="$(git -C "$app" rev-list --count HEAD)" \
    "$builder" bash /src/deploy/scripts/build-app.sh || return
  printf %s "$tree" > "$seen"
}

# Every update of an installed app must be signed with the same key. Made once; back it up.
signing_key() {
  local keys=$base/secrets/android
  if [[ -s $keys/release.jks ]]; then return; fi
  install -d -m 700 "$keys"
  openssl rand -hex 24 | tr -d '\n' > "$keys/password"
  docker run --rm -v "$keys:/keys" "$builder" keytool -genkeypair -keystore /keys/release.jks -alias rescuevision \
    -keyalg RSA -keysize 4096 -validity 10950 -dname "CN=RescueVision" \
    -storepass:file /keys/password -keypass:file /keys/password &&
    chmod 600 "$keys"/*
}

publish_demo() { "$app/deploy/demo/public.sh" release; }

index() {
  python3 - "$media" "$commit" <<'PY'
import json, os, sys, time
from pathlib import Path
root, commit = Path(sys.argv[1]), sys.argv[2]
def read(path):
    try: return json.loads((root / path).read_text())
    except (OSError, ValueError): return None
found = {name: read(f"{name}/current.json") for name in ("film", "slides", "report")}
current = root / "android/current"
if current.exists():
    folder = f"android/{current.read_text()}"
    app = read(f"{folder}/app.json")
    if app:
        file = root / folder / "RescueVision.apk"
        found["android"] = {"url": f"/get/{folder}/RescueVision.apk", "bytes": file.stat().st_size,
            "version": f"{app['version']}.{app['build']}",
            "updated": time.strftime("%Y-%m-%d", time.gmtime(file.stat().st_mtime))}
found = {name: value for name, value in found.items() if value}
draft = root / ".index.new"
draft.write_text(json.dumps({**found, "commit": commit}))
os.replace(draft, root / "index.json")
PY
}

failed=0
[[ $# -gt 0 ]] || set -- media demo app
for part; do
  case $part in media | app | demo) ;; *) echo "unknown part $part" >&2; exit 2 ;; esac
  if "publish_$part"; then echo "$part: done"; else echo "$part: FAILED, the published version stays" >&2; failed=1; fi
  index
done
exit "$failed"
