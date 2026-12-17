#!/usr/bin/env bash
set -euo pipefail
origin=${RV_CONSOLE_ORIGIN:?}
if [[ "$origin" == https://* ]] &&
   curl -q -fs --max-time 10 --max-filesize 4096 "$origin/readyz" | grep -q '"status":"ready"'; then
  exit 0
fi
echo 'ALERT readiness'
exit 1
