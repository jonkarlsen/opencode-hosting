# opencode-hosting

Self-hosted OpenCode web UI on a LAN-only subdomain,
with a persistent systemd user service and a small usage badge injected into
the web page.

No secrets are committed here. Passwords, auth headers and the LAN login hash
are generated locally on the host by `scripts/install.sh`.

## Files

- `nginx/opencode.conf.in` — nginx `server` template, rendered locally to
  `nginx/opencode.local.conf` and symlinked into
  `/etc/nginx/sites-enabled/opencode`.
- `usage/oc-usage.js` — floating OpenCode Go usage pill. Installed to
  `/var/www/html/oc-usage.js` and injected into the page by nginx `sub_filter`.
- `systemd/opencode.service` — user service running `opencode serve --service`
  on `127.0.0.1:49374`.
- `scripts/install.sh` — installs the files above and generates the local-only
  auth files.
- `Makefile` — `make install` runs the installer.

## What is generated on the host (and not in git)

- `host.env` — local, gitignored values such as `OPENCODE_HOST` (copy the
  example below and edit on the server).
- `/etc/nginx/snippets/oc-auth.conf` — nginx LAN Basic auth plus the upstream
  `Authorization` header containing the OpenCode server password (root-only).
- `/var/www/html/oc.htpasswd` — LAN login username and APR1 hash.
- `~/.config/opencode/service.json` — OpenCode's own server password (read by
  the installer, never copied into this repo).

## Install

On the server, create the local config (gitignored):

```bash
cat > host.env <<'EOF'
OPENCODE_HOST=opencode.example.com
EOF
```

Then, as the normal user:

```bash
make install
```

This runs `scripts/install.sh`, which uses `sudo` for `/etc/nginx` and
`/var/www/html` files and reloads nginx after `nginx -t`. On a fresh host it
prints a generated LAN username/password if `/var/www/html/oc.htpasswd` does
not already exist.

Set `LAN_USER` / `LAN_PASSWORD` to control the initial LAN login. To change the
password later:

```bash
printf '%s:%s\n' 'opencode' "$(openssl passwd -apr1 'new-password')" \
  | sudo tee /var/www/html/oc.htpasswd >/dev/null
```

No nginx reload is needed for a password change.

## Notes

- `OPENCODE_HOST` must resolve to the server's LAN IP via a local DNS entry or
  DNS-only A record; it is not in a public tunnel and does not work off-LAN.
- The nginx site is loaded through `/etc/nginx/sites-enabled/*`; adding or
  removing that symlink does not require editing the main nginx config.
- If you move this repository, update the symlink with `make install`.
