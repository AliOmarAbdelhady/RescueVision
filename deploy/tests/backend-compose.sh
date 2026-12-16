#!/bin/sh
# Validate the private deployment fragment without materialising any credentials.
set -eu
cd "$(dirname "$0")/.."
export RV_BACKEND_IMAGE=rescuevision/backend:local
export RV_CONSOLE_ORIGIN=https://console.example.org
export RV_TRUSTED_PROXIES='["192.0.2.1"]'
export RV_SECRET_ROOT=/run/rv-test-secrets
export RV_STORAGE_DATA=/var/lib/rv-test-storage
docker compose -f compose.backend.yaml config --format json | python3 -c '
import json
import sys

config = json.load(sys.stdin)
if not config["networks"]["private"]["internal"]:
    raise SystemExit("Expected an internal network")
services = config["services"]
if set(services) != {"api", "worker", "seaweedfs"}:
    raise SystemExit("Unexpected backend service set")
for name, service in services.items():
    if service.get("ports") or set(service["networks"]) != {"private"}:
        raise SystemExit(f"{name} must remain private")
    for field in ("healthcheck", "cpus", "mem_limit", "pids_limit", "stop_grace_period",
                  "read_only", "user", "logging"):
        if not service.get(field):
            raise SystemExit(f"{name} needs {field}")
    if "ALL" not in service["cap_drop"] or "no-new-privileges:true" not in service["security_opt"]:
        raise SystemExit(f"Unexpected capabilities on {name}")
    if not any(v["target"].startswith("/run/secrets") and v.get("read_only")
               for v in service["volumes"]):
        raise SystemExit(f"{name} needs a read-only secret mount")
'
