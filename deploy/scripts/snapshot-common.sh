# Shared by backup.sh and check-restore.sh.
scripts=$(cd "$(dirname "$0")" && pwd)
export COMPOSE_FILE="$scripts/../compose.yaml"
umask 077
work=$(mktemp -d "${TMPDIR:-/tmp}/rv-snapshot.XXXXXXXX")
db() {
  docker compose exec -T db "$@"
}
manifest() {
  docker compose run --rm --no-deps -T api python - < "$scripts/manifest.py" | LC_ALL=C sort
}
events() {
  db psql -U postgres -XAt -v ON_ERROR_STOP=1 -d "$1" <<'SQL'
SELECT count(*) FROM dbmate.schema_migrations;
SELECT count(*) FROM public.incidents;
SELECT count(*) FROM public.media_files;
SELECT incident_id, seq, type, schema_version, audience, payload, actor_id, correlation_id, occurred_at, expires_at
FROM platform.incident_events WHERE seq > 0 ORDER BY incident_id, seq;
SQL
}
storage() {
  docker compose run --rm --no-deps -T --entrypoint tar seaweedfs -C /data "$@"
}
