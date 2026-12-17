"""One bounded sample. Only fixed metric names and aggregates leave the host."""

import json
import math
import os
import shutil
import subprocess
import time
from pathlib import Path

LIMITS = dict(p95_ms=1000, errors=1, sse_ms=5000, listener_errors=1, outbox_s=60,
              queued=100, worker_missing=1, cpu_pct=90, memory_pct=90, disk_pct=85,
              backup_s=86400)
SQL = """
SELECT coalesce(extract(epoch FROM now()-min(available_at)),0)::bigint,
       (SELECT count(*) FROM public.processing_jobs WHERE status='QUEUED'),
       (NOT EXISTS (SELECT FROM procrastinate.procrastinate_workers
                    WHERE last_heartbeat > now()-interval '60 seconds'))::int
FROM platform.outbox WHERE dispatched_at IS NULL AND available_at <= now()
"""


def compose(*args):
    return subprocess.check_output(
        ["docker", "compose", "-f", str(Path(__file__).resolve().parents[1] / "compose.yaml"), *args],
        timeout=20, stderr=subprocess.DEVNULL, text=True,
    )


def traffic(lines):
    durations = []
    errors = lag = listener = 0
    for line in lines:
        if not line.startswith("{"):
            continue
        row = json.loads(line)
        event = row.get("event")
        if event == "request":
            errors += row["status"] >= 500
            if not row["route"].endswith("/events"):
                durations.append(row["duration_ms"])
        elif event == "sse_delivery":
            lag = max(lag, row["lag_ms"])
        elif event in {"event_listener_down", "event_listener_lost", "event_stream_slow_client"}:
            listener += 1
    durations.sort()
    return dict(p95_ms=durations[math.ceil(len(durations)*.95)-1] if durations else 0,
                errors=errors, sse_ms=lag, listener_errors=listener, requests=len(durations))


def cpu():
    fields = list(map(int, Path("/proc/stat").read_text().splitlines()[0].split()[1:9]))
    return sum(fields), fields[3] + fields[4]


def sample():
    start, idle = cpu()
    time.sleep(1)
    end, idle_end = cpu()
    memory = {line.split(":")[0]: int(line.split()[1])
              for line in Path("/proc/meminfo").read_text().splitlines()}
    paths = ["/", os.environ["RV_STORAGE_DATA"], os.getenv("RV_DOCKER_ROOT", "/var/lib/docker")]
    disks = [shutil.disk_usage(path) for path in paths]
    now = time.time()
    newest = max((p.stat().st_mtime for p in Path(os.environ["RV_BACKUP_DIR"]).glob("rv-*.tar.gpg")
                  if p.is_file() and not p.is_symlink() and p.stat().st_size), default=0)
    data = traffic(compose("logs", "--no-color", "--no-log-prefix", "--since", "60s",
                           "--tail", "10000", "api").splitlines())
    row = compose("exec", "-T", "db", "psql", "-XAt", "-U", "postgres", "-d", "rescuevision",
                  "-v", "ON_ERROR_STOP=1", "-c", SQL)
    age, queued, missing = map(int, row.strip().split("|"))
    data.update(outbox_s=age, queued=queued, worker_missing=missing,
                cpu_pct=round(100*(1-(idle_end-idle)/(end-start)), 1),
                memory_pct=round(100*(1-memory["MemAvailable"]/memory["MemTotal"]), 1),
                disk_pct=max(round(100*d.used/d.total, 1) for d in disks),
                backup_s=int(now-newest) if newest <= now else LIMITS["backup_s"])
    return data


def report(data):
    alerts = [key for key, limit in LIMITS.items() if data[key] >= limit]
    print(json.dumps({"metrics": data, "alerts": alerts}, allow_nan=False))
    return 2 if "worker_missing" in alerts else int(bool(alerts))


if __name__ == "__main__":
    try:
        raise SystemExit(report(sample()))
    except (OSError, ValueError, KeyError, ArithmeticError, subprocess.SubprocessError):
        print("ALERT collection_failed")
        raise SystemExit(3) from None
