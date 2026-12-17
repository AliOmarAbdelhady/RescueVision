#!/usr/bin/env bash
# Run on the recovery host with a populated, trusted disposable snapshot.
set -euo pipefail
archive=${1:?supply a drill archive}
scripts=$(cd "$(dirname "$0")/../scripts" && pwd)
corrupt=$(mktemp)
trap 'rm -f "$corrupt"' EXIT
head -c 64 "$archive" > "$corrupt"
if "$scripts/check-restore.sh" "$corrupt"; then
  echo 'Truncated archive accepted' >&2
  exit 1
fi
"$scripts/check-restore.sh" "$archive"
