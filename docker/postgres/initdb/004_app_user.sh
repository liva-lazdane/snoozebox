#!/bin/sh
# =============================================================================
# SnoozeBox – limited database user for the backend (security)
# Runs ONCE, after 001–003, when the database is created (empty volume).
#
# The backend must NOT connect as the admin (POSTGRES_USER), who may do everything.
# This user may only read and change ROWS – it cannot create, change or drop tables.
# Name + password come from docker/.env (APP_DB_USER, APP_DB_PASSWORD).
# =============================================================================
set -e

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
     -v app_user="$APP_DB_USER" -v app_password="$APP_DB_PASSWORD" <<'EOSQL'
CREATE ROLE :"app_user" LOGIN PASSWORD :'app_password';

-- may connect and see the tables …
GRANT CONNECT ON DATABASE :"DBNAME" TO :"app_user";
GRANT USAGE ON SCHEMA public TO :"app_user";

-- … and work with rows: read, add, change, delete
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO :"app_user";
-- new ids (SERIAL columns) come from sequences
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO :"app_user";

-- NOT allowed: CREATE / ALTER / DROP tables (the admin owns them, nothing is granted for that)
EOSQL

echo "Created limited database user $APP_DB_USER"
