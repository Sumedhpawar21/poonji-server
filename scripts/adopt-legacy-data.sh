#!/usr/bin/env bash
# Copy live punji-* data into the isolated poonji volumes on first Docker cutover.
# Safe to re-run: skips when the new Postgres already has application tables.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
# shellcheck disable=SC1091
. "$ROOT/scripts/docker.sh"

legacy_running() {
  $DOCKER ps --format '{{.Names}}' | grep -qx "$1"
}

new_db_has_tables() {
  $DOCKER exec poonji-postgres \
    psql -U "${POSTGRES_ADMIN_USER:-poonji_admin}" -d "${POSTGRES_DB:-poonji}" -tAc \
    "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='public'" \
    | grep -vq '^0$'
}

if ! legacy_running punji-postgres; then
  echo "No running legacy punji-postgres; skip data adopt."
  exit 0
fi

compose up -d postgres redis qdrant
"$ROOT/scripts/wait-healthy.sh" poonji-postgres
"$ROOT/scripts/wait-healthy.sh" poonji-redis
"$ROOT/scripts/wait-healthy.sh" poonji-qdrant

if new_db_has_tables; then
  echo "New Postgres already has tables; skip data adopt."
  exit 0
fi

echo "Adopting legacy Postgres data..."
LEGACY_USER="$($DOCKER exec punji-postgres printenv POSTGRES_USER)"
LEGACY_DB="$($DOCKER exec punji-postgres printenv POSTGRES_DB)"
$DOCKER exec punji-postgres pg_dump -U "$LEGACY_USER" -d "$LEGACY_DB" --no-owner --no-acl \
  | $DOCKER exec -i poonji-postgres psql -U "${POSTGRES_ADMIN_USER:-poonji_admin}" -d "${POSTGRES_DB:-poonji}" >/dev/null

$DOCKER exec poonji-postgres psql -U "${POSTGRES_ADMIN_USER:-poonji_admin}" -d "${POSTGRES_DB:-poonji}" -v ON_ERROR_STOP=1 <<SQL
GRANT CONNECT ON DATABASE ${POSTGRES_DB:-poonji} TO ${POSTGRES_USER:-poonji_app};
GRANT ALL PRIVILEGES ON DATABASE ${POSTGRES_DB:-poonji} TO ${POSTGRES_USER:-poonji_app};
ALTER SCHEMA public OWNER TO ${POSTGRES_USER:-poonji_app};
GRANT ALL ON SCHEMA public TO ${POSTGRES_USER:-poonji_app};
GRANT ALL ON ALL TABLES IN SCHEMA public TO ${POSTGRES_USER:-poonji_app};
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO ${POSTGRES_USER:-poonji_app};
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO ${POSTGRES_USER:-poonji_app};
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO ${POSTGRES_USER:-poonji_app};
DO \$\$
DECLARE r record;
BEGIN
  FOR r IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE public.%I OWNER TO ${POSTGRES_USER:-poonji_app}', r.tablename);
  END LOOP;
  FOR r IN SELECT sequence_name FROM information_schema.sequences WHERE sequence_schema = 'public' LOOP
    EXECUTE format('ALTER SEQUENCE public.%I OWNER TO ${POSTGRES_USER:-poonji_app}', r.sequence_name);
  END LOOP;
END
\$\$;
SQL

if legacy_running punji-qdrant; then
  echo "Adopting legacy Qdrant storage..."
  compose stop qdrant
  $DOCKER stop punji-qdrant >/dev/null
  $DOCKER run --rm \
    -v poonji-server_punji_qdrant_data:/from:ro \
    -v poonji_poonji_qdrant_data:/to \
    alpine:3.20 sh -c "rm -rf /to/* /to/.[!.]* 2>/dev/null; cp -a /from/. /to/"
  compose up -d qdrant
  "$ROOT/scripts/wait-healthy.sh" poonji-qdrant
fi

echo "Legacy data adopt complete."
