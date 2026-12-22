#!/usr/bin/env bash
# Prepare one Linux host for the core stack. Run as root, once. Safe to run again:
# existing secrets and data are never replaced.
#   deploy/scripts/provision-host.sh <hostname>
set -euo pipefail
umask 077
host="${1:?usage: provision-host.sh <hostname>}"
[[ "$host" =~ ^[a-z0-9]([a-z0-9.-]*[a-z0-9])$ ]] || { echo "invalid hostname" >&2; exit 1; }
base="${RV_HOME:-/opt/rescuevision}"
secrets="$base/secrets"
random() { openssl rand -hex 32; }
keep() { [[ -s "$1" ]] || printf '%s' "$2" > "$1"; }

install -d -m 755 "$base"
install -d -m 711 "$secrets"
install -d -m 755 "$base/web" "$base/releases"
install -d -m 700 "$base/state"
install -d -m 700 -o 10001 -g 10001 "$base/storage" "$base/caddy"
mkdir -p "$secrets"/{db,api,worker,bucket,seaweedfs}

for login in password rv_api rv_citizen_api rv_worker rv_bi; do
  keep "$secrets/db/$login" "$(random)"
done
keep "$secrets/bucket/access" "provision-$(openssl rand -hex 8)"
keep "$secrets/bucket/secret" "$(random)"
api="$secrets/api"
dsn() { printf 'postgresql+asyncpg://%s:%s@db:5432/rescuevision' "$1" "$(cat "$secrets/db/$1")"; }
keep "$api/rv_database_url_app" "$(dsn rv_api)"
keep "$api/rv_database_url_citizen" "$(dsn rv_citizen_api)"
keep "$api/rv_database_url_worker" "$(dsn rv_worker)"
for key in rv_session_token_pepper rv_cursor_signing_key rv_otp_pepper rv_s3_secret_access_key; do
  keep "$api/$key" "$(random)"
done
keep "$api/rv_s3_access_key_id" "runtime-$(openssl rand -hex 8)"
# Both processes load the same settings model (deploy/backend.md).
cp "$api"/rv_* "$secrets/worker/"

if [[ ! -s "$secrets/seaweedfs/s3.json" ]]; then
  S="$secrets" python3 - > "$secrets/seaweedfs/s3.json" <<'PY'
import json, os, pathlib
root = pathlib.Path(os.environ["S"])
read = lambda name: (root / name).read_text().strip()
bucket = os.environ.get("RV_S3_BUCKET", "rescuevision")
def identity(name, access, secret, actions):
    return {"name": name, "credentials": [{"accessKey": access, "secretKey": secret}], "actions": actions}
print(json.dumps({"identities": [
    identity("provision", read("bucket/access"), read("bucket/secret"), ["Admin"]),
    identity("runtime", read("api/rv_s3_access_key_id"), read("api/rv_s3_secret_access_key"),
             [f"{action}:{bucket}" for action in ("Read", "Write", "List", "Tagging")]),
]}))
PY
fi
chown -R 999:999 "$secrets/db"
chown -R 10001:10001 "$secrets"/{api,worker,bucket,seaweedfs}
find "$secrets" -mindepth 1 -type d -exec chmod 500 {} +
find "$secrets" -type f -exec chmod 400 {} +

if [[ ! -s "$base/stack.env" ]]; then
  cat > "$base/stack.env" <<EOF
COMPOSE_PROJECT_NAME=rescuevision
RV_SECRET_ROOT=$secrets
RV_STORAGE_DATA=$base/storage
RV_CADDY_DATA=$base/caddy
RV_RELEASE_STATE=$base/state
RV_MEDIA_ROOT=$base/media
RV_CONSOLE_ORIGIN=https://$host
RV_EDGE_ADDRESS=$host
RV_TLS_MODE=local
RV_BIND_ADDRESS=0.0.0.0
RV_HTTP_PORT=80
RV_HTTPS_PORT=443
RV_TRUSTED_PROXIES=[]
EOF
fi
# Viewers can be far away: BBR keeps their downloads fast. New containers take it over.
if [[ $EUID -eq 0 && -d /etc/sysctl.d ]] && modprobe tcp_bbr 2> /dev/null; then
  (umask 022
    echo tcp_bbr > /etc/modules-load.d/rescuevision.conf
    printf '%s\n' "net.core.default_qdisc = fq" "net.ipv4.tcp_congestion_control = bbr" \
      "net.ipv4.tcp_slow_start_after_idle = 0" "net.ipv4.tcp_wmem = 4096 262144 16777216" > /etc/sysctl.d/90-rescuevision.conf)
  sysctl -q -p /etc/sysctl.d/90-rescuevision.conf
fi
echo "host ready: $base"
