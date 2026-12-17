#!/bin/sh
# Disposable stack only. Check logins via TCP and rerun the private bucket check.
set -eu
: "${COMPOSE_FILE:?}"
docker compose exec -T db bash -eu <<'BASH'
for login in rv_api rv_citizen_api rv_worker rv_bi; do
  export PGPASSWORD="$(cat "/run/db/$login")"
  result=$(psql -XAt -h 127.0.0.1 -U "$login" -d rescuevision -c \
    "SELECT rolcanlogin AND NOT rolsuper AND NOT rolbypassrls FROM pg_roles WHERE rolname=current_user")
  test "$result" = t
done
BASH
docker compose run --rm --no-deps bucket
