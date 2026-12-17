#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
export RV_BACKEND_IMAGE=rv-backend:local RV_CADDY_IMAGE=rv-edge:local RV_DATABASE_IMAGE=rv-db:local
export RV_WEB_ROOT=/test/web
export RV_SECRET_ROOT=/run/test RV_STORAGE_DATA=/test/storage RV_CADDY_DATA=/test/edge
export RV_CONSOLE_ORIGIN=https://localhost:8443 RV_TRUSTED_PROXIES='[]'
docker compose --profile dev config -q
docker compose config --format json | python3 -c '
import json, sys
config = json.load(sys.stdin)
services = config["services"]
if set(services) != {"api","worker","caddy","db","seaweedfs","bucket"}:
    raise SystemExit("Missing a core service")
for name, service in services.items():
    if bool(service.get("ports")) != (name=="caddy"):
        raise SystemExit(f"Unexpected published ports on {name}")
    if name=="caddy" and any(p["host_ip"] != "127.0.0.1" for p in service["ports"]):
        raise SystemExit("Default publication must be loopback only")
    for field in ("cpus","mem_limit","pids_limit","stop_grace_period","healthcheck","read_only","user"):
        if not service.get(field):
            raise SystemExit(f"{name} lacks {field}")
    if name!="caddy" and set(service["networks"]) != {"private"}:
        raise SystemExit(f"{name} must stay private")
if not config["networks"]["private"]["internal"]:
    raise SystemExit("Internal network required")
'
