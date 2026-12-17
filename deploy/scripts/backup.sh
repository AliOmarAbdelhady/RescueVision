#!/usr/bin/env bash
# Run on the Compose host during a maintenance window.
set -euo pipefail
: "${RV_BACKUP_DIR:?}" "${RV_BACKUP_RECIPIENT:?}"
[[ -d "$RV_BACKUP_DIR" && "$RV_BACKUP_RECIPIENT" =~ ^[[:xdigit:]]{40}$ ]]
source "$(dirname "$0")/snapshot-common.sh"
output="$RV_BACKUP_DIR/rv-$(date -u +%Y%m%dT%H%M%SZ).tar.gpg"
partial=$(mktemp "$RV_BACKUP_DIR/.partial.XXXXXXXX")
resume=0
finish() {
  rm -rf "$work"
  rm -f "$partial"
  if ((resume)); then docker compose up -d --wait --wait-timeout 180; fi
}
trap finish EXIT
gpg --batch --list-keys "$RV_BACKUP_RECIPIENT" >/dev/null
resume=1
docker compose stop caddy api worker
db pg_dump -U postgres -Fc rescuevision > "$work/database.dump"
events rescuevision > "$work/events"
manifest > "$work/manifest"
docker compose stop seaweedfs
storage -cf - . > "$work/objects.tar"
docker compose up -d --wait --wait-timeout 180
resume=0
tar -C "$work" -cf - database.dump events manifest objects.tar |
  gpg --batch --trust-model always --recipient "$RV_BACKUP_RECIPIENT" --encrypt > "$partial"
mv "$partial" "$output"
echo "Encrypted snapshot complete"
