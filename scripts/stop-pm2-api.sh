#!/usr/bin/env bash
# Free PORT so the API container can bind it. Caddy keeps reverse-proxying to PORT.
set -euo pipefail

if command -v pm2 >/dev/null 2>&1; then
  pm2 delete poonji-server >/dev/null 2>&1 || true
fi
if sudo -n pm2 delete poonji-server >/dev/null 2>&1; then
  echo "Stopped PM2 poonji-server"
fi
