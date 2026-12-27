#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
# shellcheck disable=SC1091
. "$ROOT/scripts/docker.sh"

NAME="${1:?container name}"
TRIES="${2:-40}"

for i in $(seq 1 "$TRIES"); do
  status="$($DOCKER inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$NAME" 2>/dev/null || echo missing)"
  if [ "$status" = "healthy" ]; then
    echo "$NAME is healthy"
    exit 0
  fi
  echo "waiting for $NAME ($status) [$i/$TRIES]"
  sleep 3
done

echo "$NAME did not become healthy" >&2
$DOCKER logs --tail 80 "$NAME" >&2 || true
exit 1
