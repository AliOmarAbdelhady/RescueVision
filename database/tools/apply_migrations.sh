#!/usr/bin/env bash
# Apply the dbmate migrations in a folder to one database, the way dbmate does,
# and record each in dbmate's own table so a later `dbmate up` skips them.
#
#   database/tools/apply_migrations.sh <database> [migrations-dir]
#
# Used by build.sh (a fresh database) and by the backend tests. It applies only
# the `-- migrate:up` section. A migration whose first line is
# `-- migrate:up transaction:false` (needed for CREATE INDEX CONCURRENTLY) runs
# without a wrapping transaction and holds one statement; its lock and statement
# timeouts come from the connection (the deploy's DATABASE_URL `options`). Every
# other migration runs in one transaction together with the row that records it,
# so a failure leaves nothing behind.
# Connection uses the standard libpq variables (PGHOST, PGUSER, PGPASSWORD...).
set -euo pipefail

DB_NAME="${1:?usage: apply_migrations.sh <database> [migrations-dir]}"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DIR="${2:-$HERE/../migrations}"

PSQL=(psql -v ON_ERROR_STOP=1 -X -q -d "$DB_NAME")

# The same table dbmate creates for DBMATE_MIGRATIONS_TABLE=dbmate.schema_migrations.
# It lives outside `public`, so checks.sql still counts the design's tables only.
"${PSQL[@]}" -c "CREATE SCHEMA IF NOT EXISTS dbmate;
  CREATE TABLE IF NOT EXISTS dbmate.schema_migrations (version varchar PRIMARY KEY);"

shopt -s nullglob
# dbmate refuses a folder where two files share a version, and so does this
# builder: otherwise the second file would be skipped silently.
duplicates="$(for f in "$DIR"/*.sql; do basename "$f" | cut -c1-14; done | sort | uniq -d)"
if [[ -n "$duplicates" ]]; then
  echo "✗ duplicate migration version(s): $(echo $duplicates)" >&2
  exit 1
fi

for f in "$DIR"/*.sql; do
  name="$(basename "$f")"
  if [[ ! "$name" =~ ^([0-9]{14})_[a-z0-9_]+\.sql$ ]]; then
    echo "✗ $name: migration names are YYYYMMDDHHMMSS_lower_snake.sql" >&2
    exit 1
  fi
  version="${BASH_REMATCH[1]}"

  first="$(grep -m1 -v '^[[:space:]]*$' "$f" || true)"
  case "$first" in
    "-- migrate:up") single=(--single-transaction) ;;
    "-- migrate:up transaction:false") single=() ;;
    *) echo "✗ $name: the first line must be '-- migrate:up' (optionally 'transaction:false')" >&2
       exit 1 ;;
  esac

  # dbmate refuses a file without a down block, so this builder does too:
  # otherwise a migration could pass here and fail on the real server.
  if [[ "$(grep -c '^-- migrate:down[[:space:]]*$' "$f")" != "1" ]]; then
    echo "✗ $name: needs exactly one '-- migrate:down' line (its body is a forward-only note)" >&2
    exit 1
  fi

  # $version is 14 digits (checked above), so it is safe inside the SQL text.
  applied="$("${PSQL[@]}" -At \
    -c "SELECT count(*) FROM dbmate.schema_migrations WHERE version = '$version'")"
  [[ "$applied" == "1" ]] && continue

  echo "→ migration $name"
  up="$(awk '/^-- migrate:down([[:space:]]|$)/ {exit} {print}' "$f")"
  record="INSERT INTO dbmate.schema_migrations (version) VALUES ('$version');"
  if [[ ${#single[@]} -eq 1 ]]; then
    printf '%s\n%s\n' "$up" "$record" | "${PSQL[@]}" --single-transaction -f -
  else
    # Sent as ONE query, exactly as dbmate sends it. PostgreSQL runs a query with
    # several statements in an implicit transaction, so such a migration holds a
    # single statement (CREATE INDEX CONCURRENTLY); psql -f would split it and
    # pass here while failing under dbmate on the server.
    "${PSQL[@]}" -c "$up"
    "${PSQL[@]}" -c "$record"
  fi
done
