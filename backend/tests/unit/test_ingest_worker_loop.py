"""In-process real-loop tests for ingest_worker without Docker.

Exercises the real ingest_worker.process, process_once, verify_one_file,
advance_ready_batches, schedule_pending_steps, reconcile_reclaimed_steps,
execute_step, products.register_ingest_product, and repo.queue_batch_cleanup
against a stateful in-memory relational double that enforces unique
constraints and the RV503 heavy-queue capacity trigger.
"""

from __future__ import annotations

import asyncio
import hashlib
import io
import json
import zipfile
from contextlib import asynccontextmanager
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from typing import TYPE_CHECKING, Any, cast
from uuid import UUID, uuid4

import psycopg
from botocore.exceptions import ClientError
from rescuevision_api.core.storage import Quarantine
from rescuevision_api.imagery import ingest_pipeline as pipe
from rescuevision_api.imagery.repository import ingest as repo
from rescuevision_api.jobs import ingest_worker, worker

from tests.unit.test_ingest_inspect import _JpegOpts, _make_geotiff, _make_jpeg

if TYPE_CHECKING:
    from collections.abc import AsyncIterator, Callable
    from pathlib import Path

    import pytest


class _FakeS3Body:
    def __init__(self, data: bytes) -> None:
        self._buf = io.BytesIO(data)

    def iter_chunks(self, chunk_size: int = 1024 * 1024) -> list[bytes]:
        out: list[bytes] = []
        while True:
            chunk = self._buf.read(chunk_size)
            if not chunk:
                break
            out.append(chunk)
        return out

    def close(self) -> None:
        self._buf.close()


class _LoopS3:
    def __init__(self, objects: dict[str, bytes] | None = None) -> None:
        self.objects: dict[str, bytes] = dict(objects or {})
        self.fail_get_keys: set[str] = set()
        self.on_get: Callable[[str], None] | None = None

    def get_object(self, **kwargs: object) -> dict[str, object]:
        key = str(kwargs["Key"])
        if self.on_get is not None:
            self.on_get(key)
        if key in self.fail_get_keys or key not in self.objects:
            raise ClientError({"Error": {"Code": "NoSuchKey", "Message": "Missing"}}, "GetObject")
        return {"Body": _FakeS3Body(self.objects[key])}

    def put_object(self, **kwargs: object) -> None:
        key = str(kwargs["Key"])
        body = kwargs["Body"]
        data = body.read() if hasattr(body, "read") else bytes(cast("Any", body))
        self.objects[key] = data


class _Cursor:
    def __init__(self, rows: list[tuple[Any, ...]], rowcount: int | None = None) -> None:
        self._rows = rows
        self.rowcount = len(rows) if rowcount is None else rowcount

    async def fetchone(self) -> tuple[Any, ...] | None:
        return self._rows[0] if self._rows else None

    async def fetchall(self) -> list[tuple[Any, ...]]:
        return list(self._rows)


class _FakeRV503(psycopg.Error):
    sqlstate: str | None = "RV503"


class _FakeUniqueViolation(psycopg.Error):
    sqlstate: str | None = "23505"


class _UnhandledSqlError(AssertionError):
    def __init__(self, query: str) -> None:
        super().__init__(f"Unhandled SQL: {query}")


@dataclass
class _State:
    batches: dict[UUID, dict[str, Any]] = field(default_factory=dict)
    files: dict[UUID, dict[str, Any]] = field(default_factory=dict)
    steps: dict[UUID, dict[str, Any]] = field(default_factory=dict)
    step_jobs: dict[tuple[UUID, int], UUID] = field(default_factory=dict)
    jobs: dict[UUID, dict[str, Any]] = field(default_factory=dict)
    outbox: list[dict[str, Any]] = field(default_factory=list)
    artifacts: dict[tuple[UUID, str, str], dict[str, Any]] = field(default_factory=dict)
    raster_products: dict[UUID, dict[str, Any]] = field(default_factory=dict)
    capture_sessions: dict[UUID, dict[str, Any]] = field(default_factory=dict)
    deleted_objects: dict[str, str] = field(default_factory=dict)
    events: list[tuple[UUID, str, dict[str, Any]]] = field(default_factory=list)
    active_models: set[str] = field(default_factory=set)
    force_rv503: bool = False
    now: datetime = field(default_factory=lambda: datetime.now(UTC))


class _FakeConn:
    def __init__(self, state: _State) -> None:
        self.state = state

    @asynccontextmanager
    async def transaction(self) -> AsyncIterator[None]:
        yield

    def _exec_events_and_deletes(self, q: str, params: tuple[Any, ...]) -> _Cursor | None:
        s = self.state
        if q.startswith("SELECT platform.append_event_worker"):
            if "'layer.available'" in q:
                s.events.append((params[0], "layer.available", {"job_id": str(params[1])}))
            else:
                s.events.append((params[0], str(params[1]), json.loads(str(params[2]))))
            return _Cursor([(None,)], rowcount=1)
        if "INSERT INTO platform.deleted_objects" in q:
            s.deleted_objects.setdefault(str(params[0]), str(params[1]))
            return _Cursor([], rowcount=1)
        return None

    def _exec_file_verify_selects(self, q: str, params: tuple[Any, ...]) -> _Cursor | None:
        s = self.state
        if "f.verify_after <=" in q and "FROM platform.ingest_files f" in q:
            ready = [
                f
                for f in s.files.values()
                if f["state"] == "UPLOADED"
                and s.batches[f["batch_id"]]["state"] != "CANCELLED"
                and f["verify_after"] <= s.now
            ]
            ready.sort(key=lambda f: (f["verify_after"], f["updated_at"], str(f["id"])))
            if not ready:
                return _Cursor([])
            f = ready[0]
            return _Cursor(
                [
                    (
                        f["id"],
                        f["batch_id"],
                        f["incident_id"],
                        f["quarantine_key"],
                        f["size_bytes"],
                        f["sha256"],
                        f["mime_type"],
                        f["media_kind"],
                        f["product_target"],
                        f["verify_attempts"],
                    )
                ]
            )
        if "SELECT b.state, f.state FROM platform.ingest_batches b" in q:
            b = s.batches.get(params[0])
            f_opt = s.files.get(params[1])
            if b is None or f_opt is None or f_opt["batch_id"] != params[0]:
                return _Cursor([])
            return _Cursor([(b["state"], f_opt["state"])])
        if q.startswith("SELECT id, quarantine_key, sha256, size_bytes FROM platform.ingest_files"):
            fids = set(params[0])
            file_rows: list[tuple[Any, ...]] = [
                (f["id"], f["quarantine_key"], f["sha256"], f["size_bytes"])
                for f in s.files.values()
                if f["id"] in fids and f["state"] == "VERIFIED"
            ]
            return _Cursor(file_rows)
        return None

    def _exec_file_mutations(self, q: str, params: tuple[Any, ...]) -> _Cursor | None:
        s = self.state
        res: _Cursor | None = None
        if q.startswith("UPDATE platform.ingest_files SET verify_after = now() + interval"):
            s.files[params[0]]["verify_after"] = s.now + timedelta(minutes=5)
            res = _Cursor([], rowcount=1)
        elif q.startswith("UPDATE platform.ingest_files SET verify_attempts = %s, verify_after"):
            f = s.files[params[2]]
            f["verify_attempts"] = int(params[0])
            f["verify_after"] = s.now + timedelta(seconds=int(params[1]))
            f["updated_at"] = s.now
            res = _Cursor([], rowcount=1)
        elif "SET state = 'REJECTED', skip_reason = 'corrupt_media', verify_attempts =" in q:
            f = s.files[params[1]]
            f["state"] = "REJECTED"
            f["skip_reason"] = "corrupt_media"
            f["verify_attempts"] = int(params[0])
            res = _Cursor([], rowcount=1)
        elif q.startswith("UPDATE platform.ingest_files SET state = 'REJECTED', skip_reason = %s"):
            f = s.files[params[1]]
            f["state"] = "REJECTED"
            f["skip_reason"] = params[0]
            res = _Cursor([], rowcount=1)
        elif q.startswith("UPDATE platform.ingest_files SET state = 'VERIFIED', quarantine_key ="):
            f = s.files[params[7]]
            f["state"] = "VERIFIED"
            f["quarantine_key"] = params[0]
            f["mime_type"] = params[1]
            f["media_kind"] = params[2]
            f["metadata"] = json.loads(str(params[3]))
            f["lat"] = f["lat"] if f["lat"] is not None else params[4]
            f["lon"] = f["lon"] if f["lon"] is not None else params[5]
            f["altitude_m"] = f["altitude_m"] if f["altitude_m"] is not None else params[6]
            res = _Cursor([], rowcount=1)
        elif q.startswith("UPDATE platform.ingest_files SET state = 'VERIFIED', updated_at"):
            s.files[params[0]]["state"] = "VERIFIED"
            res = _Cursor([], rowcount=1)
        return res

    def _exec_preflight_queries(self, q: str, params: tuple[Any, ...]) -> _Cursor | None:
        s = self.state
        res: _Cursor | None = None
        if "SELECT b.id, b.incident_id FROM platform.ingest_batches b" in q:
            ready_batches: list[tuple[Any, ...]] = [
                (b["id"], b["incident_id"])
                for b in s.batches.values()
                if b["state"] == "UPLOADING"
                and any(f["batch_id"] == b["id"] for f in s.files.values())
                and not any(
                    f["batch_id"] == b["id"] and f["state"] in ("DECLARED", "UPLOADING", "UPLOADED")
                    for f in s.files.values()
                )
            ]
            res = _Cursor(ready_batches)
        elif "SELECT state, revision FROM platform.ingest_batches WHERE id = %s AND state =" in q:
            b_opt = s.batches.get(params[0])
            rows = (
                [(b_opt["state"], b_opt["revision"])]
                if b_opt and b_opt["state"] == "UPLOADING"
                else []
            )
            res = _Cursor(rows)
        elif q.startswith("SELECT id, sha256, media_kind, product_target, state, skip_reason"):
            bfiles = [f for f in s.files.values() if f["batch_id"] == params[0]]
            res = _Cursor(
                [
                    (
                        f["id"],
                        f["sha256"],
                        f["media_kind"],
                        f["product_target"],
                        f["state"],
                        f["skip_reason"],
                        f["altitude_m"],
                        f["metadata"],
                        f["lat"],
                        f["lon"],
                    )
                    for f in bfiles
                ]
            )
        elif "SET state = 'READY', plan_digest = %s, groups = %s::jsonb" in q:
            b = s.batches[params[3]]
            b["state"] = "READY"
            b["plan_digest"] = params[0]
            b["groups"] = json.loads(str(params[1]))
            b["revision"] = int(params[2])
            res = _Cursor([], rowcount=1)
        elif q.startswith("INSERT INTO platform.ingest_steps ( batch_id, incident_id, logical_key"):
            sid = uuid4()
            s.steps[sid] = {
                "id": sid,
                "batch_id": params[0],
                "incident_id": params[1],
                "logical_key": "preflight",
                "stage": "PREFLIGHT",
                "state": "FAILED",
                "attempt": 1,
                "units_total": 0,
                "depends_on": [],
                "input_file_ids": [],
                "current_job_id": None,
                "reason_code": params[2],
            }
            res = _Cursor([(sid, 1)], rowcount=1)
        elif q.startswith("UPDATE platform.ingest_batches SET state = 'FAILED', revision = %s"):
            b = s.batches[params[1]]
            b["state"] = "FAILED"
            b["revision"] = int(params[0])
            res = _Cursor([], rowcount=1)
        return res

    def _ready_steps(self, limit: int) -> list[tuple[Any, ...]]:
        s = self.state
        out: list[tuple[Any, ...]] = []
        for st in s.steps.values():
            b = s.batches[st["batch_id"]]
            if (
                st["state"] == "PENDING"
                and st["current_job_id"] is None
                and b["state"] == "RUNNING"
                and all(s.steps[d]["state"] == "SUCCEEDED" for d in st["depends_on"])
            ):
                out.append(
                    (
                        st["id"],
                        st["batch_id"],
                        st["incident_id"],
                        st["stage"],
                        st["attempt"],
                        st["units_total"],
                        b["owner_user_id"],
                    )
                )
        return out[:limit]

    def _exec_scheduling(self, q: str, params: tuple[Any, ...]) -> _Cursor | None:
        s = self.state
        res: _Cursor | None = None
        if q == "SELECT count(*)::int FROM public.processing_jobs WHERE status = 'QUEUED'":
            res = _Cursor([(sum(1 for j in s.jobs.values() if j["status"] == "QUEUED"),)])
        elif "WHERE s.state = 'PENDING' AND s.current_job_id IS NULL" in q:
            res = _Cursor(self._ready_steps(int(params[0])))
        elif q.startswith("SELECT s.state, s.current_job_id, b.state FROM platform.ingest_steps s"):
            st_opt = s.steps.get(params[0])
            if st_opt is None:
                res = _Cursor([])
            else:
                b = s.batches[st_opt["batch_id"]]
                res = _Cursor([(st_opt["state"], st_opt["current_job_id"], b["state"])])
        elif q.startswith("INSERT INTO public.processing_jobs"):
            if s.force_rv503 or sum(1 for j in s.jobs.values() if j["status"] == "QUEUED") >= 5:
                raise _FakeRV503
            jid = params[0]
            s.jobs[jid] = {
                "id": jid,
                "incident_id": params[1],
                "job_type": params[2],
                "requested_by": params[3],
                "payload": json.loads(str(params[4])),
                "correlation_id": params[5],
                "status": "QUEUED",
                "lease_token": None,
                "error_code": None,
            }
            res = _Cursor([], rowcount=1)
        elif q.startswith("INSERT INTO platform.ingest_step_jobs"):
            sj_key = (params[0], int(params[1]))
            if sj_key in s.step_jobs:
                raise _FakeUniqueViolation
            s.step_jobs[sj_key] = params[2]
            res = _Cursor([], rowcount=1)
        elif q.startswith("INSERT INTO platform.outbox"):
            s.outbox.append({"job_id": str(params[0])})
            res = _Cursor([], rowcount=1)
        return res

    def _exec_step_lifecycle(self, q: str, params: tuple[Any, ...]) -> _Cursor | None:
        s = self.state
        res: _Cursor | None = None
        if q.startswith("UPDATE platform.ingest_steps SET state = 'RUNNING', current_job_id = %s"):
            st = s.steps[params[1]]
            st["state"] = "RUNNING"
            st["current_job_id"] = params[0]
            res = _Cursor([], rowcount=1)
        elif "ON j.id = s.current_job_id WHERE s.state = 'RUNNING' AND j.status = 'FAILED'" in q:
            failed_rows: list[tuple[Any, ...]] = [
                (
                    st["id"],
                    st["batch_id"],
                    st["incident_id"],
                    st["attempt"],
                    st["units_total"],
                    s.jobs[st["current_job_id"]]["error_code"],
                )
                for st in s.steps.values()
                if st["state"] == "RUNNING"
                and st["current_job_id"] in s.jobs
                and s.jobs[st["current_job_id"]]["status"] == "FAILED"
            ]
            res = _Cursor(failed_rows)
        elif q.startswith("UPDATE platform.ingest_steps SET state = 'FAILED', reason_code = %s"):
            st = s.steps[params[1]]
            st["state"] = "FAILED"
            st["reason_code"] = params[0]
            st["current_job_id"] = None
            res = _Cursor([], rowcount=1)
        elif "WHERE state IN ('DRAFT', 'UPLOADING') AND expires_at <= now()" in q:
            res = _Cursor([])
        elif q.startswith("SELECT 1 FROM public.ai_models WHERE task = %s::model_task"):
            res = _Cursor([(1,)]) if str(params[0]) in s.active_models else _Cursor([])
        elif q.startswith("UPDATE platform.ingest_steps SET state = %s, blocker_codes = ARRAY[%s]"):
            st = s.steps[params[3]]
            if st["current_job_id"] == params[4] and st["state"] == "RUNNING":
                st["state"] = params[0]
                st["blocker_codes"] = [params[1]]
                st["reason_code"] = params[2]
                st["current_job_id"] = None
            res = _Cursor([], rowcount=1)
        return res

    def _fence_ok(self, params: tuple[Any, ...], *, check_cancel: bool) -> dict[str, Any] | None:
        s = self.state
        job_id, batch_id, step_id, attempt, token = params
        b = s.batches.get(batch_id)
        st = s.steps.get(step_id)
        j = s.jobs.get(job_id)
        if (
            b is None
            or (check_cancel and b["state"] == "CANCELLED")
            or st is None
            or st["state"] != "RUNNING"
            or st["current_job_id"] != job_id
            or st["attempt"] != attempt
            or j is None
            or j["lease_token"] != token
            or j["status"] != "RUNNING"
        ):
            return None
        return {"batch": b, "step": st}

    def _exec_step_fences_and_products(self, q: str, params: tuple[Any, ...]) -> _Cursor | None:
        s = self.state
        res: _Cursor | None = None
        if q.startswith("SELECT b.state, s.attempt, s.input_file_ids, b.owner_user_id"):
            hit = self._fence_ok(params, check_cancel=False)
            res = (
                _Cursor(
                    [
                        (
                            hit["batch"]["state"],
                            hit["step"]["attempt"],
                            hit["step"]["input_file_ids"],
                            hit["batch"]["owner_user_id"],
                        )
                    ]
                )
                if hit
                else _Cursor([])
            )
        elif q.startswith("SELECT 1 FROM platform.ingest_batches b JOIN platform.ingest_steps s"):
            res = _Cursor([(1,)]) if self._fence_ok(params, check_cancel=True) else _Cursor([])
        elif q.startswith("SELECT session_id FROM platform.ingest_batches WHERE id = %s"):
            res = _Cursor([(s.batches[params[0]].get("session_id"),)])
        elif q.startswith("INSERT INTO public.capture_sessions"):
            sid = uuid4()
            s.capture_sessions[sid] = {
                "id": sid,
                "incident_id": params[0],
                "uploaded_by": params[1],
            }
            res = _Cursor([(sid,)], rowcount=1)
        elif q.startswith("UPDATE platform.ingest_batches SET session_id = %s"):
            s.batches[params[1]]["session_id"] = params[0]
            res = _Cursor([], rowcount=1)
        elif q == "SELECT id FROM public.raster_products WHERE id = %s":
            res = _Cursor([(params[0],)]) if params[0] in s.raster_products else _Cursor([])
        return res

    def _exec_outputs_and_parent(self, q: str, params: tuple[Any, ...]) -> _Cursor | None:
        s = self.state
        res: _Cursor | None = None
        if q.startswith("SELECT j.correlation_id FROM public.processing_jobs j"):
            session_id, job_id, incident_id, token = params
            j = s.jobs.get(job_id)
            ok = (
                j is not None
                and j["incident_id"] == incident_id
                and j["lease_token"] == token
                and j["status"] == "RUNNING"
                and session_id in s.capture_sessions
            )
            res = _Cursor([(j["correlation_id"],)]) if ok and j is not None else _Cursor([])
        elif q.startswith("INSERT INTO public.raster_products"):
            pid = params[0]
            if pid not in s.raster_products:
                s.raster_products[pid] = {
                    "id": pid,
                    "session_id": params[1],
                    "product_type": params[2],
                    "storage_key": params[3],
                    "bounds": params[5:9] if len(params) >= 9 else None,
                }
                res = _Cursor([], rowcount=1)
            else:
                res = _Cursor([], rowcount=0)
        elif q.startswith("INSERT INTO platform.ingest_artifacts"):
            art_key = (params[3], str(params[4]), str(params[5]))
            if art_key not in s.artifacts:
                s.artifacts[art_key] = {
                    "id": params[0],
                    "batch_id": params[1],
                    "step_id": params[3],
                    "kind": params[4],
                    "storage_key": params[5],
                    "raster_product_id": params[8],
                }
                res = _Cursor([], rowcount=1)
            else:
                res = _Cursor([], rowcount=0)
        elif q.startswith("UPDATE platform.ingest_steps SET state = 'SUCCEEDED'"):
            st = s.steps[params[2]]
            st["state"] = "SUCCEEDED"
            st["units_done"] = params[0]
            st["units_total"] = params[1]
            res = _Cursor([], rowcount=1)
        elif q == "SELECT state, revision FROM platform.ingest_batches WHERE id = %s FOR UPDATE":
            b = s.batches.get(params[0])
            res = _Cursor([(b["state"], b["revision"])]) if b else _Cursor([])
        elif q == "SELECT state FROM platform.ingest_steps WHERE batch_id = %s":
            rows = [(st["state"],) for st in s.steps.values() if st["batch_id"] == params[0]]
            res = _Cursor(rows)
        elif q.startswith("UPDATE platform.ingest_batches SET state = %s, revision = %s"):
            b = s.batches[params[2]]
            b["state"] = params[0]
            b["revision"] = int(params[1])
            res = _Cursor([], rowcount=1)
        return res

    async def execute(self, sql: str, params: tuple[Any, ...] = ()) -> _Cursor:
        q = " ".join(sql.split())
        if q == "SELECT pg_advisory_xact_lock(1247457911, 41)":
            return _Cursor([(None,)])
        for handler in (
            self._exec_events_and_deletes,
            self._exec_file_verify_selects,
            self._exec_file_mutations,
            self._exec_preflight_queries,
            self._exec_scheduling,
            self._exec_step_lifecycle,
            self._exec_step_fences_and_products,
            self._exec_outputs_and_parent,
        ):
            res = handler(q, params)
            if res is not None:
                return res
        raise _UnhandledSqlError(q)


class _FakePool:
    def __init__(self, state: _State) -> None:
        self.state = state

    @asynccontextmanager
    async def connection(self) -> AsyncIterator[Any]:
        yield _FakeConn(self.state)


async def test_several_rounds_of_process_create_one_job_per_step_and_respect_queue_limit() -> None:
    state = _State()
    incident_id, owner_id, batch_id = uuid4(), uuid4(), uuid4()
    state.batches[batch_id] = {
        "id": batch_id,
        "incident_id": incident_id,
        "owner_user_id": owner_id,
        "state": "RUNNING",
        "revision": 2,
        "groups": [],
    }
    step_ids = [uuid4() for _ in range(4)]
    for idx, sid in enumerate(step_ids):
        state.steps[sid] = {
            "id": sid,
            "batch_id": batch_id,
            "incident_id": incident_id,
            "stage": "ORTHOMOSAIC",
            "state": "PENDING",
            "attempt": 1,
            "units_total": 1,
            "depends_on": [],
            "input_file_ids": [],
            "current_job_id": None,
            "logical_key": f"s{idx}",
        }

    storage = Quarantine(cast("Any", _LoopS3()), "rv-bucket")
    conn = cast("Any", _FakeConn(state))

    # Round 1: schedules only 3 (MAX_BULK_QUEUED_JOBS) to leave headroom out of 5.
    assert await ingest_worker.process_once(conn, storage) is True
    assert len(state.jobs) == 3
    assert len(state.step_jobs) == 3
    assert sum(1 for st in state.steps.values() if st["state"] == "RUNNING") == 3
    assert sum(1 for st in state.steps.values() if st["state"] == "PENDING") == 1

    # Rounds 2..5: QUEUED jobs are left alone; zero duplicate jobs are created.
    for _ in range(4):
        await ingest_worker.process_once(conn, storage)
    assert len(state.jobs) == 3
    assert len(state.step_jobs) == 3

    # Free one queue slot and verify concurrent RV503 leaves the 4th step PENDING cleanly.
    first_job = next(iter(state.jobs.values()))
    first_job["status"] = "RUNNING"
    state.force_rv503 = True
    assert await ingest_worker.schedule_pending_steps(conn) == 0
    assert state.steps[step_ids[3]]["state"] == "PENDING"

    state.force_rv503 = False
    assert await ingest_worker.schedule_pending_steps(conn) == 1
    assert len(state.jobs) == 4
    assert state.steps[step_ids[3]]["state"] == "RUNNING"


async def test_damaged_zip_and_undownloadable_object_do_not_block_or_kill_process_loop(
    tmp_path: Path,
) -> None:
    good_jpg = tmp_path / "good.jpg"
    g_size, g_sha = _make_jpeg(good_jpg, _JpegOpts(with_gps=False, camera="Mavic 3"))

    bad_zip = tmp_path / "damaged.zip"
    with zipfile.ZipFile(bad_zip, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("photo.jpg", b"not-empty-payload-" * 30)
    mutated = bytearray(bad_zip.read_bytes())
    for i in range(42, min(len(mutated) - 30, 58)):
        mutated[i] ^= 0xFF
    bad_bytes = bytes(mutated)
    bad_sha = hashlib.sha256(bad_bytes).hexdigest()

    s3 = _LoopS3({"quarantine/bad.zip": bad_bytes, "quarantine/good.jpg": good_jpg.read_bytes()})
    s3.fail_get_keys.add("quarantine/missing.jpg")
    storage = Quarantine(cast("Any", s3), "rv-bucket")

    state = _State()
    incident_id, owner_id, batch_id = uuid4(), uuid4(), uuid4()
    state.batches[batch_id] = {
        "id": batch_id,
        "incident_id": incident_id,
        "owner_user_id": owner_id,
        "state": "UPLOADING",
        "revision": 1,
        "groups": [],
    }
    f_missing, f_zip, f_good = uuid4(), uuid4(), uuid4()
    t0 = state.now
    state.files[f_missing] = {
        "id": f_missing,
        "batch_id": batch_id,
        "incident_id": incident_id,
        "quarantine_key": "quarantine/missing.jpg",
        "size_bytes": 100,
        "sha256": "a" * 64,
        "mime_type": "image/jpeg",
        "media_kind": "PHOTO",
        "product_target": None,
        "state": "UPLOADED",
        "skip_reason": None,
        "metadata": {},
        "lat": None,
        "lon": None,
        "altitude_m": None,
        "verify_attempts": 0,
        "verify_after": t0 - timedelta(seconds=30),
        "updated_at": t0 - timedelta(seconds=30),
    }
    state.files[f_zip] = {
        "id": f_zip,
        "batch_id": batch_id,
        "incident_id": incident_id,
        "quarantine_key": "quarantine/bad.zip",
        "size_bytes": len(bad_bytes),
        "sha256": bad_sha,
        "mime_type": "application/zip",
        "media_kind": "ARCHIVE",
        "product_target": None,
        "state": "UPLOADED",
        "skip_reason": None,
        "metadata": {},
        "lat": None,
        "lon": None,
        "altitude_m": None,
        "verify_attempts": 0,
        "verify_after": t0 - timedelta(seconds=20),
        "updated_at": t0 - timedelta(seconds=20),
    }
    state.files[f_good] = {
        "id": f_good,
        "batch_id": batch_id,
        "incident_id": incident_id,
        "quarantine_key": "quarantine/good.jpg",
        "size_bytes": g_size,
        "sha256": g_sha,
        "mime_type": "image/jpeg",
        "media_kind": "PHOTO",
        "product_target": None,
        "state": "UPLOADED",
        "skip_reason": None,
        "metadata": {},
        "lat": None,
        "lon": None,
        "altitude_m": None,
        "verify_attempts": 0,
        "verify_after": t0 - timedelta(seconds=10),
        "updated_at": t0 - timedelta(seconds=10),
    }

    stop = asyncio.Event()
    task = asyncio.create_task(ingest_worker.process(cast("Any", _FakePool(state)), storage, stop))
    for _ in range(50):
        if state.files[f_good]["state"] == "VERIFIED":
            break
        await asyncio.sleep(0.01)
    stop.set()
    await asyncio.wait_for(task, timeout=2.0)

    assert state.files[f_missing]["verify_attempts"] == 1
    assert state.files[f_missing]["verify_after"] > t0
    assert state.files[f_zip]["state"] == "REJECTED"
    assert state.files[f_zip]["skip_reason"] == "archive_invalid"
    assert state.files[f_good]["state"] == "VERIFIED"

    conn = cast("Any", _FakeConn(state))
    for _ in range(ingest_worker.MAX_VERIFY_ATTEMPTS):
        state.files[f_missing]["verify_after"] = state.now - timedelta(seconds=1)
        await ingest_worker.verify_one_file(conn, storage)
    assert state.files[f_missing]["state"] == "REJECTED"
    assert state.batches[batch_id]["state"] == "READY"
    assert state.batches[batch_id]["groups"][0]["needs_review_reasons"] == ["missing_gps"]


async def test_correction_transitions_stuck_uploading_batch_to_ready() -> None:
    state = _State()
    incident_id, owner_id, batch_id, file_id = uuid4(), uuid4(), uuid4(), uuid4()
    state.batches[batch_id] = {
        "id": batch_id,
        "incident_id": incident_id,
        "owner_user_id": owner_id,
        "state": "UPLOADING",
        "revision": 3,
        "groups": [],
    }
    state.files[file_id] = {
        "id": file_id,
        "batch_id": batch_id,
        "incident_id": incident_id,
        "quarantine_key": f"incidents/{incident_id}/media/{file_id}",
        "size_bytes": 1024,
        "sha256": "b" * 64,
        "mime_type": "image/jpeg",
        "media_kind": "PHOTO",
        "product_target": None,
        "state": "VERIFIED",
        "skip_reason": None,
        "metadata": {"camera_model": "Mavic 3"},
        "lat": 30.05,
        "lon": 31.23,
        "altitude_m": 40.0,
        "verify_attempts": 0,
        "verify_after": state.now,
        "updated_at": state.now,
    }
    storage = Quarantine(cast("Any", _LoopS3()), "rv-bucket")
    assert await ingest_worker.process_once(cast("Any", _FakeConn(state)), storage) is True
    assert state.batches[batch_id]["state"] == "READY"
    assert len(state.batches[batch_id]["groups"]) == 1
    assert state.batches[batch_id]["groups"][0]["needs_review_reasons"] == []


async def test_cancel_during_verification_cleans_up_promoted_object(tmp_path: Path) -> None:
    jpg = tmp_path / "cancel_me.jpg"
    size, sha = _make_jpeg(jpg)
    s3 = _LoopS3({"quarantine/c.jpg": jpg.read_bytes()})
    state = _State()
    incident_id, owner_id, batch_id, file_id = uuid4(), uuid4(), uuid4(), uuid4()
    state.batches[batch_id] = {
        "id": batch_id,
        "incident_id": incident_id,
        "owner_user_id": owner_id,
        "state": "UPLOADING",
        "revision": 1,
        "groups": [],
    }
    state.files[file_id] = {
        "id": file_id,
        "batch_id": batch_id,
        "incident_id": incident_id,
        "quarantine_key": "quarantine/c.jpg",
        "size_bytes": size,
        "sha256": sha,
        "mime_type": "image/jpeg",
        "media_kind": "PHOTO",
        "product_target": None,
        "state": "UPLOADED",
        "skip_reason": None,
        "metadata": {},
        "lat": None,
        "lon": None,
        "altitude_m": None,
        "verify_attempts": 0,
        "verify_after": state.now - timedelta(seconds=1),
        "updated_at": state.now,
    }

    def _cancel_mid_download(_key: str) -> None:
        state.batches[batch_id]["state"] = "CANCELLED"

    s3.on_get = _cancel_mid_download
    storage = Quarantine(cast("Any", s3), "rv-bucket")
    await ingest_worker.verify_one_file(cast("Any", _FakeConn(state)), storage)

    assert state.files[file_id]["state"] == "UPLOADED"
    promoted_key = f"incidents/{incident_id}/media/{file_id}"
    assert state.deleted_objects.get(promoted_key) == "batch_cancelled"


async def test_cancel_after_one_step_succeeded_preserves_succeeded_artifact_output() -> None:
    batch_id, step_ok = uuid4(), uuid4()
    kept_key = f"incidents/{uuid4()}/media/ortho-done"
    discard_key = "quarantine/pending-upload"
    state = _State()
    state.steps[step_ok] = {"id": step_ok, "batch_id": batch_id, "state": "SUCCEEDED"}
    state.artifacts[(step_ok, "ORTHOMOSAIC", kept_key)] = {
        "batch_id": batch_id,
        "step_id": step_ok,
        "storage_key": kept_key,
    }
    state.files[uuid4()] = {
        "batch_id": batch_id,
        "quarantine_key": kept_key,
        "s3_upload_id": None,
    }
    state.files[uuid4()] = {
        "batch_id": batch_id,
        "quarantine_key": discard_key,
        "s3_upload_id": "upload-1",
    }

    class _FakeResult:
        def __init__(self, rows: list[tuple[Any, ...]]) -> None:
            self._rows = rows

        def all(self) -> list[tuple[Any, ...]]:
            return self._rows

    class _FakeSession:
        async def execute(self, stmt: Any, params: dict[str, Any]) -> _FakeResult:
            sql = " ".join(str(stmt).split())
            if "FROM platform.ingest_files f" in sql:
                assert "s.state = 'SUCCEEDED'" in sql
                assert "a.storage_key = f.quarantine_key" in sql
                protected = {
                    a["storage_key"]
                    for a in state.artifacts.values()
                    if a["batch_id"] == params["batch"]
                    and state.steps[a["step_id"]]["state"] == "SUCCEEDED"
                }
                rows = [
                    (f["quarantine_key"], f["s3_upload_id"])
                    for f in state.files.values()
                    if f["batch_id"] == params["batch"] and f["quarantine_key"] not in protected
                ]
                return _FakeResult(rows)
            if "INSERT INTO platform.deleted_objects" in sql:
                for key in params["keys"]:
                    state.deleted_objects[str(key)] = str(params["reason"])
            return _FakeResult([])

    open_mp = await repo.queue_batch_cleanup(
        cast("Any", _FakeSession()), batch_id, "batch_cancelled"
    )
    assert open_mp == [(discard_key, "upload-1")]
    assert discard_key in state.deleted_objects
    assert kept_key not in state.deleted_objects


async def test_orthomosaic_registers_raster_product_and_approved_model_waits_capability(
    tmp_path: Path,
) -> None:
    tif = tmp_path / "ortho.tif"
    size, sha = _make_geotiff(tif, with_crs=True)
    incident_id, owner_id, batch_id, file_id = uuid4(), uuid4(), uuid4(), uuid4()
    promoted_key = f"incidents/{incident_id}/media/{file_id}"
    s3 = _LoopS3({promoted_key: tif.read_bytes()})
    storage = Quarantine(cast("Any", s3), "rv-bucket")

    state = _State()
    state.active_models.add("PERSON_DETECTION")
    state.batches[batch_id] = {
        "id": batch_id,
        "incident_id": incident_id,
        "owner_user_id": owner_id,
        "state": "RUNNING",
        "revision": 2,
        "groups": [],
    }
    state.files[file_id] = {
        "id": file_id,
        "batch_id": batch_id,
        "incident_id": incident_id,
        "quarantine_key": promoted_key,
        "size_bytes": size,
        "sha256": sha,
        "mime_type": "image/tiff",
        "media_kind": "GEOTIFF",
        "product_target": "ORTHOMOSAIC",
        "state": "VERIFIED",
        "skip_reason": None,
        "metadata": {},
        "lat": None,
        "lon": None,
        "altitude_m": None,
        "verify_attempts": 0,
        "verify_after": state.now,
        "updated_at": state.now,
    }
    ortho_step, person_step = uuid4(), uuid4()
    state.steps[ortho_step] = {
        "id": ortho_step,
        "batch_id": batch_id,
        "incident_id": incident_id,
        "stage": "ORTHOMOSAIC",
        "state": "PENDING",
        "attempt": 1,
        "units_total": 1,
        "depends_on": [],
        "input_file_ids": [file_id],
        "current_job_id": None,
        "logical_key": "orthomosaic",
    }
    state.steps[person_step] = {
        "id": person_step,
        "batch_id": batch_id,
        "incident_id": incident_id,
        "stage": "PERSON_DETECTION",
        "state": "PENDING",
        "attempt": 1,
        "units_total": 1,
        "depends_on": [],
        "input_file_ids": [file_id],
        "current_job_id": None,
        "logical_key": "person_detection",
    }

    conn = cast("Any", _FakeConn(state))
    assert await ingest_worker.schedule_pending_steps(conn) == 2

    ortho_job_id = state.steps[ortho_step]["current_job_id"]
    token1 = uuid4()
    state.jobs[ortho_job_id]["status"] = "RUNNING"
    state.jobs[ortho_job_id]["lease_token"] = token1
    await ingest_worker.execute_step(
        conn,
        storage,
        worker.Job(
            id=ortho_job_id,
            token=token1,
            kind="REGISTER_RASTER",
            payload=state.jobs[ortho_job_id]["payload"],
            incident=incident_id,
        ),
    )
    assert state.steps[ortho_step]["state"] == "SUCCEEDED"
    assert file_id in state.raster_products
    assert state.raster_products[file_id]["product_type"] == "ORTHOMOSAIC"
    art = state.artifacts[(ortho_step, "ORTHOMOSAIC", promoted_key)]
    assert art["raster_product_id"] == file_id
    assert any(ev[1] == "layer.available" for ev in state.events)

    person_job_id = state.steps[person_step]["current_job_id"]
    token2 = uuid4()
    state.jobs[person_job_id]["status"] = "RUNNING"
    state.jobs[person_job_id]["lease_token"] = token2
    await ingest_worker.execute_step(
        conn,
        storage,
        worker.Job(
            id=person_job_id,
            token=token2,
            kind="ANALYZE",
            payload=state.jobs[person_job_id]["payload"],
            incident=incident_id,
        ),
    )
    assert state.steps[person_step]["state"] == "WAITING_CAPABILITY"
    assert state.steps[person_step]["reason_code"] == "capability_disabled"
    assert state.batches[batch_id]["state"] == "WAITING"


async def test_failed_auto_preflight_records_visible_failed_step_and_allows_retry(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    state = _State()
    incident_id, owner_id, batch_id, file_id = uuid4(), uuid4(), uuid4(), uuid4()
    state.batches[batch_id] = {
        "id": batch_id,
        "incident_id": incident_id,
        "owner_user_id": owner_id,
        "state": "UPLOADING",
        "revision": 1,
        "groups": [],
    }
    state.files[file_id] = {
        "id": file_id,
        "batch_id": batch_id,
        "incident_id": incident_id,
        "quarantine_key": f"incidents/{incident_id}/media/{file_id}",
        "size_bytes": 1024,
        "sha256": "c" * 64,
        "mime_type": "image/jpeg",
        "media_kind": "PHOTO",
        "product_target": None,
        "state": "VERIFIED",
        "skip_reason": None,
        "metadata": {},
        "lat": 30.0,
        "lon": 31.0,
        "altitude_m": 40.0,
        "verify_attempts": 0,
        "verify_after": state.now,
        "updated_at": state.now,
    }

    def _boom(_inputs: object) -> str:
        raise RuntimeError

    monkeypatch.setattr(pipe, "compute_plan_digest", _boom)
    assert await ingest_worker.advance_ready_batches(cast("Any", _FakeConn(state))) == 1
    assert state.batches[batch_id]["state"] == "FAILED"
    preflight_steps = [st for st in state.steps.values() if st["stage"] == "PREFLIGHT"]
    assert len(preflight_steps) == 1
    assert preflight_steps[0]["state"] == "FAILED"
    assert preflight_steps[0]["reason_code"] == "preflight_failed"
    assert "PREFLIGHT" in pipe.allowed_actions(
        "FAILED", is_owner=True, can_upload=True, can_analyze=False, has_files=True
    )


async def test_partial_zip_promotion_queues_uploaded_members_on_retry(tmp_path: Path) -> None:
    jpg = tmp_path / "photo.jpg"
    _make_jpeg(jpg)
    archive = tmp_path / "photos.zip"
    with zipfile.ZipFile(archive, "w") as zf:
        zf.write(jpg, "a.jpg")
        zf.write(jpg, "b.jpg")

    class _FailSecondUpload(_LoopS3):
        def put_object(self, **kwargs: object) -> None:
            if len(self.objects) > 1:
                raise OSError
            super().put_object(**kwargs)

    key = "quarantine/photos.zip"
    raw = archive.read_bytes()
    s3 = _FailSecondUpload({key: raw})
    state = _State()
    batch, file_id = uuid4(), uuid4()
    state.batches[batch] = {"state": "UPLOADING"}
    state.files[file_id] = {
        "id": file_id,
        "batch_id": batch,
        "incident_id": uuid4(),
        "quarantine_key": key,
        "size_bytes": len(raw),
        "sha256": hashlib.sha256(raw).hexdigest(),
        "mime_type": "application/zip",
        "media_kind": "ARCHIVE",
        "product_target": None,
        "state": "UPLOADED",
        "verify_attempts": 0,
        "verify_after": state.now,
        "updated_at": state.now,
    }
    storage = Quarantine(cast("Any", s3), "rv-bucket")
    assert await ingest_worker.verify_one_file(cast("Any", _FakeConn(state)), storage)
    assert state.files[file_id]["verify_attempts"] == 1
    (promoted,) = set(s3.objects) - {key}
    assert state.deleted_objects[promoted] == "ingest_retry_cleanup"
    assert key not in state.deleted_objects
