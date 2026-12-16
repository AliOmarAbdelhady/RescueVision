#!/usr/bin/env bash
# PostgreSQL entrypoint runs this only on an empty data volume.
set -euo pipefail
export PGUSER=postgres PGDATABASE=rescuevision
sql=(psql -X -q -v ON_ERROR_STOP=1)
for file in /database/schema/*.sql; do
  "${sql[@]}" -f "$file"
done
PGOPTIONS="-c lock_timeout=2s -c statement_timeout=120s" bash /database/tools/apply_migrations.sh rescuevision
"${sql[@]}" -f /database/seed/01_reference_data.sql
"${sql[@]}" <<'SQL'
DO $$
DECLARE
    account record;
    secret text;
BEGIN
    FOR account IN SELECT * FROM (VALUES
        ('rv_api', 'rescuevision_app'),
        ('rv_citizen_api', 'rescuevision_citizen'),
        ('rv_worker', 'rescuevision_worker'),
        ('rv_bi', 'rescuevision_readonly')
    ) AS roles(login_name, group_name)
    LOOP
        secret := rtrim(pg_read_file('/run/db/' || account.login_name), E'\r\n');
        IF secret !~ '^[a-zA-Z0-9_-]{32,128}$' THEN
            RAISE EXCEPTION 'Invalid login secret for %', account.login_name;
        END IF;
        EXECUTE format('CREATE ROLE %I LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD %L IN ROLE %I',
                       account.login_name, secret, account.group_name);
    END LOOP;
END $$;
SQL
touch "$PGDATA/rv-initialized"
