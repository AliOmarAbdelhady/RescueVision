#!/usr/bin/env bash
# Only restore trusted snapshots. Never start a proxy or application worker.
set -euo pipefail
archive=${1:?supply the encrypted archive}
source "$(dirname "$0")/snapshot-common.sh"
export COMPOSE_PROJECT_NAME="rvdrill$(openssl rand -hex 12)"
export RV_STORAGE_DATA="$work/storage"
cleanup() {
  local status=0
  docker compose down --volumes --timeout 30 || status=$?
  rm -rf "$work"
  return "$status"
}
trap cleanup EXIT
# The parent is accessible only to this operator. The storage container uses UID 10001.
mkdir "$RV_STORAGE_DATA"
chmod 777 "$RV_STORAGE_DATA"
gpg --batch --decrypt "$archive" > "$work/snapshot.tar"
tar -C "$work" -xf "$work/snapshot.tar" database.dump events manifest objects.tar
test -s "$work/manifest" || { echo 'No sample object to verify' >&2; exit 1; }
test "$(wc -l < "$work/events")" -gt 3 || { echo 'No event to replay' >&2; exit 1; }
storage -xf - < "$work/objects.tar"
docker compose up -d --wait --wait-timeout 180 db seaweedfs
db createdb -U postgres -T template0 drill
db pg_restore -U postgres -d drill --exit-on-error < "$work/database.dump"
events drill > "$work/replayed"
cmp "$work/events" "$work/replayed"
db bash -eu <<'BASH'
for role in rv_api rv_citizen_api rv_worker rv_bi; do
  export PGPASSWORD="$(cat "/run/db/$role")"
  test "$(psql -h 127.0.0.1 -U "$role" -d drill -XAt -v ON_ERROR_STOP=1 -c \
    "SELECT NOT rolsuper AND NOT rolbypassrls FROM pg_roles WHERE rolname=current_user")" = t
done
export PGPASSWORD="$(cat /run/db/rv_api)"
visible=$(psql -h 127.0.0.1 -U rv_api -d drill -XAt -v ON_ERROR_STOP=1 -c \
  "SELECT row_security_active('platform.incident_events') AND NOT EXISTS (SELECT FROM platform.incident_events)")
test "$visible" = t
BASH
manifest > "$work/restored"
cmp "$work/manifest" "$work/restored"
test "$SECONDS" -le 7200
echo "Database, restricted login, event replay and object hashes verified in ${SECONDS}s"
