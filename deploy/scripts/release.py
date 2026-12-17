"""Deploy an authenticated manifest to an already provisioned Compose project."""

import fcntl
import hashlib
import json
import os
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
IMAGES = {"backend": "RV_BACKEND_IMAGE", "edge": "RV_CADDY_IMAGE", "database": "RV_DATABASE_IMAGE"}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def hash_web(root):
    require(root.is_absolute() and (root / "index.html").is_file(), "missing absolute web root")
    digest = hashlib.sha256()
    for path in sorted(root.rglob("*")):
        require(not path.is_symlink(), "symlink in web bundle")
        if path.is_file():
            digest.update(str(path.relative_to(root)).encode() + b"\0")
            with path.open("rb") as stream:
                digest.update(hashlib.file_digest(stream, "sha256").digest())
    return digest.hexdigest()


def validate(record):
    require(set(record) == {*IMAGES, "storage", "models", "web", "web_digest"}, "invalid manifest")
    for name in (*IMAGES, "storage"):
        require(re.fullmatch(r"[a-z0-9][a-z0-9./:_-]*@sha256:[a-f0-9]{64}", record[name]),
                "unverified image reference")
    require(record["models"] == {}, "model activation requires the model service release")
    require(hash_web(Path(record["web"])) == record["web_digest"], "web digest mismatch")


def compose(record, *args, timeout=240):
    env = dict(os.environ, RV_WEB_ROOT=record["web"])
    env.update({setting: record[name] for name, setting in IMAGES.items()})
    return subprocess.check_output(
        ["docker", "compose", "-f", str(ROOT / "deploy/compose.yaml"), *args],
        timeout=timeout, env=env, text=True,
    ).strip()


def versions(record):
    return compose(record, "exec", "-T", "db", "psql", "-XAt", "-U", "postgres",
                   "-d", "rescuevision", "-v", "ON_ERROR_STOP=1", "-c",
                   "SELECT version FROM dbmate.schema_migrations ORDER BY version").splitlines()


def activate(record):
    for service in ("api", "worker", "caddy"):
        compose(record, "up", "-d", "--no-deps", "--wait", "--wait-timeout", "180", service)
    origin = os.environ["RV_CONSOLE_ORIGIN"]
    for path, expected in (("/readyz", b'"status":"ready"'), ("/", b'id="root"')):
        body = subprocess.check_output(
            ["curl", "-q", "-fsS", "--proto", "=https", "--max-time", "15", "--max-filesize",
             "1048576", "-H", "Accept: text/html", origin + path], timeout=20,
        )
        require(expected in body, "release smoke failed")
        if path == "/":
            require(body == (Path(record["web"]) / "index.html").read_bytes(), "wrong bundle")


def check_base(record):
    services = json.loads(compose(record, "config", "--format", "json"))["services"]
    for service, key in (("db", "database"), ("seaweedfs", "storage")):
        require(services[service]["image"] == record[key], "base configuration mismatch")
        container = compose(record, "ps", "-q", service)
        running = subprocess.check_output(["docker", "inspect", "-f", "{{.Image}}", container],
                                          text=True, timeout=10)
        expected = subprocess.check_output(["docker", "image", "inspect", "-f", "{{.Id}}",
                                            record[key]], text=True, timeout=10)
        require(running == expected, "base upgrade requires a separate maintenance window")


def release(state, manifest):
    pending = state / "pending"
    require(not pending.exists(), "interrupted release, inspect and fix forward")
    history = state / "history.json"
    saved = json.loads(history.read_text()) if history.exists() else {}
    current = saved.get("current")
    rollback = manifest is None
    target = saved.get("previous") if rollback else json.loads(manifest.read_text())
    require(target, "no compatible release")
    validate(target)
    if current:
        validate(current)
    if os.getenv("RV_RELEASE_OFFLINE") != "1":
        compose(target, "pull", "db", "seaweedfs", "api", "worker", "caddy", timeout=900)
    check_base(target)
    before = versions(target)
    if current:
        require(before == saved["versions"], "migration drift, fix forward")
        check_base(current)
    expected = sorted(p.name[:14] for p in (ROOT / "database/migrations").glob("*.sql"))
    require(expected and before == expected[:len(before)], "incompatible migration history")
    migrate = before != expected
    require(not rollback or not migrate, "rollback cannot run migrations")
    pending.write_text(json.dumps(target))
    if migrate:
        compose(target, "stop", "caddy", "api", "worker")
        compose(target, "exec", "-T", "-e", "PGUSER=postgres", "-e",
                "PGOPTIONS=-c lock_timeout=2s -c statement_timeout=120s",
                "db", "bash", "/database/tools/apply_migrations.sh", "rescuevision", timeout=900)
        require(versions(target) == expected, "migration incomplete, fix forward")
    try:
        activate(target)
    except (ValueError, OSError, subprocess.SubprocessError):
        if current and not migrate and versions(target) == before:
            activate(current)
            pending.unlink()
        raise
    tmp = state / "history.tmp"
    tmp.write_text(json.dumps(dict(current=target, previous=None if migrate else current,
                                   versions=expected), indent=2))
    tmp.replace(history)
    pending.unlink()


def main():
    if sys.argv[1:2] == ["hash-web"] and len(sys.argv) == 3:
        print(hash_web(Path(sys.argv[2])))
        return
    require(sys.argv[1:] == ["rollback"] or (len(sys.argv) == 3 and sys.argv[1] == "deploy"),
            "expected deploy MANIFEST or rollback")
    os.umask(0o077)
    state = Path(os.environ["RV_RELEASE_STATE"])
    with (state / "lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        release(state, Path(sys.argv[2]) if len(sys.argv) == 3 else None)


if __name__ == "__main__":
    main()
