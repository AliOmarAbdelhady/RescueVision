"""The event contract in ``contracts/events/`` (rule C2, step 2.7).

``events.schema.json`` holds the JSON Schema of the envelope, the catch-up
answer, the ``resync.required`` frame and every payload (each with its event
type and schema version). ``fixtures/`` holds a recorded stream and catch-up
answers built from the same models, which the web and mobile tests replay.
Every payload model lives in ``events/schemas.py`` (docs/BACKEND.md, "Events and live updates"); a
test fails if one is defined anywhere else.

    uv run rescuevision-events ../contracts/events           # write
    uv run rescuevision-events --check ../contracts/events   # drift gate
"""

from __future__ import annotations

import argparse
import json
import sys
from collections.abc import Sequence
from datetime import UTC, datetime
from pathlib import Path
from typing import Final
from uuid import UUID

from fastapi.sse import format_sse_event

from rescuevision_api.events import schemas
from rescuevision_api.events.schemas import CatchUpOut, EventOut, EventPayload, ResyncOut
from rescuevision_api.events.stream import RETRY_MS, heartbeat_frame

SCHEMA_FILE: Final = "events.schema.json"
# Fixed values, so the fixtures are the same on every run.
_INCIDENT: Final = UUID("01939a00-0000-7000-8000-000000000001")
_CORRELATION: Final = UUID("01939a00-0000-7000-8000-000000000002")
_OCCURRED: Final = datetime(2026, 12, 14, 9, 21, 7, 512000, tzinfo=UTC)


def payload_classes() -> list[type[EventPayload]]:
    """Every payload model, in event-type order (only those in events/schemas.py)."""
    found: list[type[EventPayload]] = []
    stack = list(EventPayload.__subclasses__())
    while stack:
        cls = stack.pop()
        stack.extend(cls.__subclasses__())
        if cls.__module__ == schemas.__name__:
            found.append(cls)
    return sorted(found, key=lambda cls: (cls.event_type, cls.schema_version))


def document() -> dict[str, object]:
    return {
        "envelope": EventOut.model_json_schema(),
        "catch_up": CatchUpOut.model_json_schema(),
        "resync_required": ResyncOut.model_json_schema(),
        "payloads": {
            f"{cls.event_type}@{cls.schema_version}": {
                "type": cls.event_type,
                "schema_version": cls.schema_version,
                "schema": cls.model_json_schema(),
            }
            for cls in payload_classes()
        },
    }


def _json(value: object) -> str:
    return json.dumps(value, indent=2, sort_keys=True, ensure_ascii=False) + "\n"


def files() -> dict[str, str]:
    """Every file of the contract, by path relative to ``contracts/events``."""
    resync = ResyncOut(incident_id=_INCIDENT, next_since=1842)
    stream = b"".join(
        [
            format_sse_event(comment="open", id="1840", retry=RETRY_MS),
            heartbeat_frame(1841),
            format_sse_event(data_str=resync.model_dump_json(), event=resync.type, id="1842"),
        ]
    ).decode()
    caught_up = CatchUpOut(events=[], next_since=1842, resync_required=False)
    resync_answer = CatchUpOut(events=[], next_since=1842, resync_required=True)
    envelope = EventOut(
        id=1843,
        schema_version=1,
        incident_id=_INCIDENT,
        type="example.changed",
        occurred_at=_OCCURRED,
        correlation_id=_CORRELATION,
        payload={"example_id": str(_CORRELATION)},
    )
    return {
        SCHEMA_FILE: _json(document()),
        "fixtures/stream-open-heartbeat-resync.txt": stream,
        "fixtures/catch-up-empty.json": _json(caught_up.model_dump(mode="json")),
        "fixtures/catch-up-resync.json": _json(resync_answer.model_dump(mode="json")),
        "fixtures/envelope.json": _json(envelope.model_dump(mode="json")),
    }


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="rescuevision-events",
        description="Write the event contract, or check the committed one matches the code.",
    )
    parser.add_argument("path", type=Path, help="normally ../contracts/events")
    parser.add_argument("--check", action="store_true", help="exit 1 if any file differs")
    args = parser.parse_args(argv)
    root: Path = args.path
    expected = files()
    if not args.check:
        for name, content in expected.items():
            (root / name).parent.mkdir(parents=True, exist_ok=True)
            (root / name).write_text(content, encoding="utf-8")
        return 0
    stale = [
        name
        for name, content in expected.items()
        if not (root / name).exists() or (root / name).read_text(encoding="utf-8") != content
    ]
    extra = sorted(
        str(path.relative_to(root))
        for path in root.rglob("*")
        if path.is_file() and str(path.relative_to(root)) not in expected
    )
    if stale or extra:
        sys.stderr.write(f"{root} differs from the code (stale {stale}, unknown {extra})\n")
        return 1
    return 0
