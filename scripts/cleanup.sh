#!/usr/bin/env bash
# Remove leftover / stopped Poonji containers, unused networks, and dangling images.
# Named data volumes are kept.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
# shellcheck disable=SC1091
. "$ROOT/scripts/docker.sh"

REMOVE_LEGACY_DATA="${REMOVE_LEGACY_DATA:-0}"

LEGACY_CONTAINERS=(
  poonji-api-blue
  poonji-api-green
  poonji-proxy
  punji-postgres
  punji-redis
  punji-qdrant
)

echo "Removing leftover project containers..."
for name in "${LEGACY_CONTAINERS[@]}"; do
  if $DOCKER ps -aq -f "name=^/${name}$" | grep -q .; then
    if [ "$REMOVE_LEGACY_DATA" != "1" ] && [[ "$name" == punji-* ]] && $DOCKER ps --format '{{.Names}}' | grep -qx "$name"; then
      echo "  keeping running legacy $name until data adopt finishes"
      continue
    fi
    $DOCKER rm -f "$name" >/dev/null
    echo "  removed $name"
  fi
done

echo "Removing stopped poonji-* containers..."
stopped="$($DOCKER ps -aq -f "name=poonji-" -f "status=exited" -f "status=created" -f "status=dead" || true)"
if [ -n "${stopped}" ]; then
  $DOCKER rm -f ${stopped} >/dev/null
fi

echo "Pruning unused Poonji networks..."
$DOCKER network rm punji_default poonji-server_default server_default poonji_edge >/dev/null 2>&1 || true

echo "Pruning dangling images..."
$DOCKER image prune -f >/dev/null

echo "Cleanup complete. Data volumes were not deleted."
$DOCKER ps -a --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}" | grep -E "NAMES|poonji-|punji-" || true
