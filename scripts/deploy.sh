#!/usr/bin/env bash
# Rebuild and restart the API container. Caddy already proxies localhost:3000.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if docker info >/dev/null 2>&1; then
  DOCKER=(docker)
elif sudo -n docker info >/dev/null 2>&1; then
  DOCKER=(sudo -n docker)
else
  echo "Docker is not available." >&2
  exit 1
fi

"${DOCKER[@]}" compose up -d --build --remove-orphans

for i in $(seq 1 60); do
  status="$("${DOCKER[@]}" inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' poonji-api 2>/dev/null || echo missing)"
  if [ "$status" = "healthy" ]; then
    break
  fi
  if [ "$i" -eq 60 ]; then
    echo "poonji-api did not become healthy" >&2
    "${DOCKER[@]}" logs --tail 80 poonji-api >&2 || true
    exit 1
  fi
  echo "waiting for poonji-api ($status) [$i/60]"
  sleep 3
done

# Drop leftover stopped project containers. Named volumes are kept.
stopped="$("${DOCKER[@]}" ps -aq -f "name=poonji-" -f "status=exited" -f "status=created" -f "status=dead" || true)"
if [ -n "${stopped}" ]; then
  "${DOCKER[@]}" rm -f ${stopped} >/dev/null
fi

curl -fsS "http://127.0.0.1:${PORT:-3000}/health"
echo
echo "Deploy complete."
