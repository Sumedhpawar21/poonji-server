#!/bin/sh
set -eu

echo "Waiting for Postgres..."
i=0
until pg_isready -h postgres -d "${POSTGRES_DB:-poonji}" >/dev/null 2>&1; do
  i=$((i + 1))
  if [ "$i" -ge 60 ]; then
    echo "Postgres did not become ready in time" >&2
    exit 1
  fi
  sleep 1
done

echo "Applying database schema..."
npx drizzle-kit push --force

echo "Ensuring notification tables..."
node --input-type=module -e "
import postgres from 'postgres';
import { readFileSync } from 'fs';
const sql = postgres(process.env.DATABASE_URL);
await sql.unsafe(readFileSync('scripts/ensure-notifications-tables.sql','utf8'));
await sql.end();
console.log('notifications tables ok');
"

echo "Starting API..."
exec node dist/index.js
