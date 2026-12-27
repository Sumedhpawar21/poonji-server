#!/usr/bin/env bash
# Keep host Caddy reverse-proxying to the backend PORT. No color switching.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if [ -f "$ROOT/.env" ]; then
  set -a
  # shellcheck disable=SC1091
  . "$ROOT/.env"
  set +a
fi

PORT="${PORT:-3000}"

if [ ! -f /etc/caddy/Caddyfile ] || ! command -v caddy >/dev/null 2>&1; then
  echo "Host Caddy not found; backend is published on PORT ${PORT}."
  exit 0
fi

run_root() {
  if [ "$(id -u)" -eq 0 ]; then
    "$@"
  else
    sudo -n "$@"
  fi
}

if run_root grep -q "poonji-api.sumedhdev.tech" /etc/caddy/Caddyfile; then
  run_root python3 - "$PORT" <<'PY'
from pathlib import Path
import sys
port = sys.argv[1]
path = Path("/etc/caddy/Caddyfile")
text = path.read_text()
needle = "poonji-api.sumedhdev.tech"
lines = text.splitlines(True)
out = []
i = 0
replaced = False
while i < len(lines):
    if lines[i].lstrip().startswith(needle):
        out.append(lines[i])
        i += 1
        depth = lines[i-1].count("{") - lines[i-1].count("}")
        while i < len(lines) and depth > 0:
            if "reverse_proxy" in lines[i]:
                indent = lines[i][: len(lines[i]) - len(lines[i].lstrip())]
                out.append(f"{indent}reverse_proxy localhost:{port}\n")
                replaced = True
            else:
                out.append(lines[i])
            depth += lines[i].count("{") - lines[i].count("}")
            i += 1
        continue
    out.append(lines[i])
    i += 1
if not replaced:
    raise SystemExit("poonji-api Caddy site is missing reverse_proxy")
path.write_text("".join(out))
PY
else
  printf '\npoonji-api.sumedhdev.tech {\n\treverse_proxy localhost:%s\n}\n' "$PORT" | run_root tee -a /etc/caddy/Caddyfile >/dev/null
fi

run_root caddy validate --config /etc/caddy/Caddyfile
run_root systemctl reload caddy
echo "Caddy reverse_proxy localhost:${PORT}"
