#!/usr/bin/env bash
# Pull is done by GitHub Actions. This rebuilds the API container and restarts it.
# Caddy stays pointed at PORT the whole time.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

# Production .env is root-owned. Re-run as root so Docker, Caddy, and .env work.
if [ "$(id -u)" -ne 0 ] && [ -f "$ROOT/.env" ] && [ ! -r "$ROOT/.env" ]; then
  exec sudo -n bash "$ROOT/scripts/deploy.sh" "$@"
fi

if [ -f "$ROOT/.env" ]; then
  set -a
  # shellcheck disable=SC1091
  . "$ROOT/.env"
  set +a
fi

PORT="${PORT:-3000}"

for key in POSTGRES_ADMIN_PASSWORD POSTGRES_PASSWORD REDIS_PASSWORD QDRANT_API_KEY; do
  if [ -z "${!key:-}" ]; then
    echo "Missing $key in .env" >&2
    exit 1
  fi
done

if [ -f "$ROOT/firebase-service-account.json" ]; then
  chmod 644 "$ROOT/firebase-service-account.json"
fi

# shellcheck disable=SC1091
. "$ROOT/scripts/docker.sh"

"$ROOT/scripts/cleanup.sh"

compose up -d postgres redis qdrant
"$ROOT/scripts/wait-healthy.sh" poonji-postgres
"$ROOT/scripts/wait-healthy.sh" poonji-redis
"$ROOT/scripts/wait-healthy.sh" poonji-qdrant
"$ROOT/scripts/adopt-legacy-data.sh"

# Free PORT if the old PM2 process is still bound to it.
"$ROOT/scripts/stop-pm2-api.sh"

compose up -d --build --force-recreate --remove-orphans api
"$ROOT/scripts/wait-healthy.sh" poonji-api 60

"$ROOT/scripts/ensure-caddy.sh"

REMOVE_LEGACY_DATA=1 "$ROOT/scripts/cleanup.sh"

curl -fsS "http://127.0.0.1:${PORT}/health"
echo
echo "Deploy complete. Caddy reverse-proxies localhost:${PORT}."
