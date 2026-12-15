"""Rule C2: the event contract in ``contracts/events`` (step 2.7).

The committed files equal what the code writes; every payload model lives in
events/schemas.py, so the export cannot miss one; the recorded fixtures parse
under the browser's rules and validate against the models; and the real
OpenAPI contract generates a TypeScript client that types both answers of the
events route.
"""

from __future__ import annotations

import importlib
import pkgutil
from pathlib import Path
from typing import ClassVar

import pytest
import rescuevision_api
from rescuevision_api.events import contract
from rescuevision_api.events import schemas as event_schemas
from rescuevision_api.events.schemas import CatchUpOut, EventOut, EventPayload, ResyncOut

from tests.fixtures.contract_tools import CONTRACT, CONTRACTS_DIR, ContractTools
from tests.fixtures.sse import parse_frames

EVENTS_DIR = CONTRACTS_DIR / "events"
GENERATE = (
    "openapi-typescript openapi.json --output schema.d.ts\n"
    "tsc --strict --noEmit --target es2022 --module esnext --moduleResolution bundler"
    " --skipLibCheck false schema.d.ts use.ts"
)
ROUTE = 'paths["/api/v1/incidents/{incident_id}/events"]["get"]'
USE = f"""\
import type {{ paths }} from "./schema";
type Ok = {ROUTE}["responses"][200]["content"];
type Query = NonNullable<{ROUTE}["parameters"]["query"]>;
export const query: Query = {{ since: 0, limit: 25 }};
export const asJson: Ok["application/json"] = {{
  events: [],
  next_since: 1842,
  resync_required: false,
}};
export const asStream: Ok["text/event-stream"] = "id: 1842\\n";
"""
MISUSE = f"""\
import type {{ paths }} from "./schema";
type Ok = {ROUTE}["responses"][200]["content"];
export const asJson: Ok["application/json"] = {{ events: [], next_since: "1842" }};
export const asStream: Ok["text/event-stream"] = 1;
"""


def test_the_committed_event_contract_matches_the_code() -> None:
    assert contract.main(["--check", str(EVENTS_DIR)]) == 0


def test_the_check_fails_on_a_stale_or_unknown_file(tmp_path: Path) -> None:
    assert contract.main([str(tmp_path)]) == 0
    assert contract.main(["--check", str(tmp_path)]) == 0
    (tmp_path / contract.SCHEMA_FILE).write_text("{}\n", encoding="utf-8")
    assert contract.main(["--check", str(tmp_path)]) == 1
    assert contract.main([str(tmp_path)]) == 0
    (tmp_path / "fixtures" / "left-over.json").write_text("{}\n", encoding="utf-8")
    assert contract.main(["--check", str(tmp_path)]) == 1


def test_every_payload_model_is_in_events_schemas() -> None:
    for module in pkgutil.walk_packages(rescuevision_api.__path__, "rescuevision_api."):
        importlib.import_module(module.name)
    stack = list(EventPayload.__subclasses__())
    outside: list[str] = []
    while stack:
        cls = stack.pop()
        stack.extend(cls.__subclasses__())
        if cls.__module__.startswith("rescuevision_api.") and cls not in contract.payload_classes():
            outside.append(f"{cls.__module__}.{cls.__name__}")
    assert outside == []


def test_the_export_lists_each_payload_with_its_type_and_version(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    class Probe(EventPayload):
        event_type: ClassVar[str] = "test.probe"
        schema_version: ClassVar[int] = 2
        n: int

    monkeypatch.setattr(Probe, "__module__", event_schemas.__name__)
    payloads = contract.document()["payloads"]
    assert isinstance(payloads, dict)
    entry = payloads["test.probe@2"]
    assert (entry["type"], entry["schema_version"]) == ("test.probe", 2)
    assert entry["schema"]["required"] == ["n"]


def test_the_recorded_stream_parses_and_validates() -> None:
    text = (EVENTS_DIR / "fixtures" / "stream-open-heartbeat-resync.txt").read_text("utf-8")
    frames, rest = parse_frames(text)
    assert rest == ""
    assert [f.id for f in frames] == ["1840", "1841", "1842"]
    assert frames[0].retry == "3000"
    assert frames[1].comments == ("heartbeat",)
    assert frames[2].event == "resync.required"
    assert frames[2].data is not None
    assert ResyncOut.model_validate_json(frames[2].data).next_since == 1842


@pytest.mark.parametrize(
    ("name", "model"),
    [
        ("catch-up-empty.json", CatchUpOut),
        ("catch-up-resync.json", CatchUpOut),
        ("envelope.json", EventOut),
    ],
)
def test_the_recorded_answers_validate(name: str, model: type[CatchUpOut | EventOut]) -> None:
    model.model_validate_json((EVENTS_DIR / "fixtures" / name).read_text("utf-8"))


def test_the_client_types_both_answers_of_the_events_route(
    contract_tools: ContractTools,
) -> None:
    files = {"openapi.json": CONTRACT.read_text(encoding="utf-8"), "use.ts": USE}
    code, output = contract_tools.run(files, GENERATE)
    assert code == 0, output
    code, output = contract_tools.run({**files, "use.ts": MISUSE}, GENERATE)
    assert code != 0, output
    assert "use.ts(3," in output, output
    assert "use.ts(4," in output, output
