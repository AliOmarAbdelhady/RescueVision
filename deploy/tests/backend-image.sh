#!/bin/sh
# Exercise the same image and runtime restrictions for both entry points.
set -eu
image=${1:?Supply the built backend image}
docker run --rm --read-only --cap-drop ALL --security-opt no-new-privileges \
  --network none --tmpfs /tmp:size=64m,mode=1777 "$image" sh -ec '
    test "$(id -u)" = 10001
    test -x "$(command -v rescuevision-api)"
    test -x "$(command -v rescuevision-worker)"
    test -x /usr/bin/file
    test -r /usr/share/fonts/truetype/dejavu/DejaVuSans.ttf
    for tool in uv gcc pytest; do
      if command -v "$tool"; then exit 1; fi
    done
    python -c "import rescuevision_api.main, rescuevision_api.jobs.worker, rasterio, uharfbuzz
from rescuevision_api.core.passwords import _common_passwords
if not _common_passwords():
    raise SystemExit(1)"
  '
