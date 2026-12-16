#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
if [ -f "$ROOT/host.env" ]; then
  set -a
  # shellcheck disable=SC1091
  . "$ROOT/host.env"
  set +a
fi
OPENCODE_HOST="${OPENCODE_HOST:-}"
LAN_USER="${LAN_USER:-opencode}"
SERVICE_JSON="${OPENCODE_SERVICE_JSON:-$HOME/.config/opencode/service.json}"
SYSTEMD_UNIT="$HOME/.config/systemd/user/opencode.service"

if [ "$(id -u)" -eq 0 ]; then
  echo "Run as your normal user; the script calls sudo only for host files." >&2
  exit 1
fi
if [ -z "$OPENCODE_HOST" ]; then
  echo "Set OPENCODE_HOST in host.env (see README.md)." >&2
  exit 1
fi
case "$OPENCODE_HOST" in
  *[!A-Za-z0-9.-]*|.*|*..*) echo "Invalid OPENCODE_HOST: $OPENCODE_HOST" >&2; exit 1 ;;
esac
if [ ! -f "$SERVICE_JSON" ]; then
  echo "Missing $SERVICE_JSON (start OpenCode once to create it)." >&2
  exit 1
fi

tmp="$(mktemp)"
trap 'rm -f "$tmp"' EXIT

# 1. Usage badge script served by nginx.
sudo install -m 644 "$ROOT/usage/oc-usage.js" /var/www/html/oc-usage.js

# 2. Render the host-specific nginx site and link it into sites-enabled.
sed "s/@OPENCODE_HOST@/$OPENCODE_HOST/g" "$ROOT/nginx/opencode.conf.in" > "$ROOT/nginx/opencode.local.conf"
sudo ln -sfn "$ROOT/nginx/opencode.local.conf" /etc/nginx/sites-enabled/opencode

# 3. Nginx auth snippet. The upstream Authorization header contains the
#    OpenCode server password, so generate it locally and keep it root-only.
python3 - "$SERVICE_JSON" > "$tmp" <<'PY'
import base64
import json
import sys

with open(sys.argv[1]) as fh:
    password = json.load(fh)["password"]
token = base64.b64encode(f"opencode:{password}".encode()).decode()
print('auth_basic "OpenCode (LAN)";')
print("auth_basic_user_file /var/www/html/oc.htpasswd;")
print(f'proxy_set_header Authorization "Basic {token}";')
PY
sudo install -m 600 "$tmp" /etc/nginx/snippets/oc-auth.conf

# 4. LAN Basic auth password file (create once; keep existing on re-run).
if [ ! -f /var/www/html/oc.htpasswd ]; then
  if [ -n "${LAN_PASSWORD:-}" ]; then
    password="$LAN_PASSWORD"
  else
    password="$(openssl rand -hex 4)"
    echo "Generated LAN login: user=$LAN_USER password=$password"
  fi
  hash="$(openssl passwd -apr1 "$password")"
  printf '%s:%s\n' "$LAN_USER" "$hash" > "$tmp"
  sudo install -m 644 "$tmp" /var/www/html/oc.htpasswd
else
  echo "Keeping existing /var/www/html/oc.htpasswd"
fi

# 5. Persistent OpenCode server user service.
install -d "$HOME/.config/systemd/user"
install -m 644 "$ROOT/systemd/opencode.service" "$SYSTEMD_UNIT"
systemctl --user daemon-reload
systemctl --user enable opencode.service
if ! systemctl --user is-active --quiet opencode.service; then
  systemctl --user start opencode.service
fi

# 6. Validate and reload nginx.
sudo nginx -t
sudo systemctl reload nginx

echo "OpenCode hosting installed."
