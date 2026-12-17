"""Rules C1 and C4 with the real tools (``contracts/tools``):

- ``oasdiff breaking`` between the released baseline and the current contract;
- the TypeScript client generates from the contract and compiles under ``--strict``.

Each gate is also shown to fail on a bad input, so a pass means something.
"""

from __future__ import annotations

from typing import Literal

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from rescuevision_api import openapi
from rescuevision_api.main import build_routes

from tests.fixtures.contract_tools import (
    CONTRACT,
    RELEASED_CONTRACT,
    SEVERITY_LEVELS,
    ContractTools,
)

# A removed optional response field is an ERR (Pydantic still sends it, and
# clients read it); renamed path parameters break the generated client paths.
BREAKING = (
    "oasdiff breaking base.json revision.json --fail-on WARN --format text"
    f" --severity-levels {SEVERITY_LEVELS} --include-path-params --allow-external-refs=false"
)
GENERATE = (
    "openapi-typescript openapi.json --output schema.d.ts\n"
    "tsc --strict --noEmit --target es2022 --module esnext --moduleResolution bundler"
    " --skipLibCheck false schema.d.ts {extra}"
)


class _CaseV1(BaseModel):
    id: str
    status: Literal["OPEN", "CLOSED"]
    note: str | None = None


class _CaseRemovedField(BaseModel):
    id: str
    note: str | None = None


class _CaseWithoutNote(BaseModel):
    id: str
    status: Literal["OPEN", "CLOSED"]


class _CaseAddedField(BaseModel):
    id: str
    status: Literal["OPEN", "CLOSED"]
    note: str | None = None
    triage: str | None = None


def _contract(model: type[BaseModel], *, param: str = "case_id", with_limit: bool = False) -> str:
    app = build_routes()

    if with_limit:

        @app.get(f"/api/v1/cases/{{{param}}}", response_model=model)
        async def read_case_limited(request: Request, limit: int = 25) -> dict[str, str]:
            return {"id": str(request.path_params[param]), "limit": str(limit)}

    else:

        @app.get(f"/api/v1/cases/{{{param}}}", response_model=model)
        async def read_case(request: Request) -> dict[str, str]:
            return {"id": str(request.path_params[param])}

    return openapi.render(openapi.document(app))


class _Event(BaseModel):
    id: int
    type: str


class _CatchUp(BaseModel):
    events: list[_Event]
    next_cursor: int | None


def _sse_contract() -> str:
    """The catch-up route of docs/BACKEND.md, "Events and live updates": JSON or an event stream."""
    app: FastAPI = build_routes()

    @app.get(
        "/api/v1/incidents/{incident_id}/events",
        response_model=_CatchUp,
        responses={
            200: {
                "content": {"text/event-stream": {"schema": {"type": "string"}}},
                "description": "Missed events as JSON, or a live stream.",
            }
        },
    )
    async def events(incident_id: str) -> JSONResponse:
        return JSONResponse({"events": [], "next_cursor": None, "incident": incident_id})

    return openapi.render(openapi.document(app))


def test_no_breaking_change_since_the_released_contract(contract_tools: ContractTools) -> None:
    code, output = contract_tools.run(
        {
            "base.json": RELEASED_CONTRACT.read_text(encoding="utf-8"),
            "revision.json": CONTRACT.read_text(encoding="utf-8"),
        },
        BREAKING,
    )
    assert code == 0, output


def test_removing_a_response_field_is_reported_as_breaking(contract_tools: ContractTools) -> None:
    code, output = contract_tools.run(
        {"base.json": _contract(_CaseV1), "revision.json": _contract(_CaseRemovedField)},
        BREAKING,
    )
    assert code != 0, output
    assert "status" in output, output


def test_removing_an_optional_response_field_is_reported_as_breaking(
    contract_tools: ContractTools,
) -> None:
    # Pydantic sends a defaulted field on every response, so clients rely on it.
    code, output = contract_tools.run(
        {"base.json": _contract(_CaseV1), "revision.json": _contract(_CaseWithoutNote)},
        BREAKING,
    )
    assert code != 0, output
    assert "response-optional-property-removed" in output, output


def test_a_warning_level_change_fails_the_gate(contract_tools: ContractTools) -> None:
    # Removing an optional query parameter is only a WARN in oasdiff.
    code, output = contract_tools.run(
        {
            "base.json": _contract(_CaseV1, with_limit=True),
            "revision.json": _contract(_CaseV1),
        },
        BREAKING,
    )
    assert code != 0, output
    assert "warning" in output, output


def test_renaming_a_path_parameter_is_reported_as_breaking(
    contract_tools: ContractTools,
) -> None:
    code, output = contract_tools.run(
        {"base.json": _contract(_CaseV1), "revision.json": _contract(_CaseV1, param="id")},
        BREAKING,
    )
    assert code != 0, output


def test_adding_an_optional_response_field_is_not_breaking(contract_tools: ContractTools) -> None:
    code, output = contract_tools.run(
        {"base.json": _contract(_CaseV1), "revision.json": _contract(_CaseAddedField)},
        BREAKING,
    )
    assert code == 0, output


def test_the_typescript_client_generates_from_the_contract(contract_tools: ContractTools) -> None:
    code, output = contract_tools.run(
        {"openapi.json": CONTRACT.read_text(encoding="utf-8")}, GENERATE.format(extra="")
    )
    assert code == 0, output


USE_CASE = """\
import type { paths } from "./schema";
type Read = paths["/api/v1/cases/{case_id}"]["get"];
type Case = Read["responses"][200]["content"]["application/json"];
export const open: Case["status"] = "OPEN";
"""


def test_the_generated_types_are_usable_and_strict(contract_tools: ContractTools) -> None:
    files = {"openapi.json": _contract(_CaseV1), "use.ts": USE_CASE}
    code, output = contract_tools.run(files, GENERATE.format(extra="use.ts"))
    assert code == 0, output

    # The same code against a contract without the field must not compile.
    files["openapi.json"] = _contract(_CaseRemovedField)
    code, output = contract_tools.run(files, GENERATE.format(extra="use.ts"))
    assert code != 0, output
    assert "status" in output, output


NULLABLE_USE = """\
import type { paths } from "./schema";
type Read = paths["/api/v1/cases/{case_id}"]["get"];
type Case = Read["responses"][200]["content"]["application/json"];
declare const c: Case;
export const note: string = c.note;
"""


def test_the_client_is_compiled_with_strict_null_checks(contract_tools: ContractTools) -> None:
    # ``note`` may be null or absent; only --strict refuses treating it as a string.
    files = {"openapi.json": _contract(_CaseV1), "use.ts": NULLABLE_USE}
    code, output = contract_tools.run(files, GENERATE.format(extra="use.ts"))
    assert code != 0, output
    assert "use.ts(5," in output, output  # the line that reads ``c.note``


SSE_USE = """\
import type { paths } from "./schema";
type Ok = paths["/api/v1/incidents/{incident_id}/events"]["get"]["responses"][200]["content"];
export const asJson: Ok["application/json"] = {
  events: [{ id: 1, type: "alert.raised" }],
  next_cursor: null,
};
export const asStream: Ok["text/event-stream"] = "id: 1\\n";
"""

SSE_MISUSE = """\
import type { paths } from "./schema";
type Ok = paths["/api/v1/incidents/{incident_id}/events"]["get"]["responses"][200]["content"];
export const asJson: Ok["application/json"] = { events: [{ id: "1" }], next_cursor: null };
export const asStream: Ok["text/event-stream"] = 1;
"""


def test_a_json_or_event_stream_response_generates_both_types(
    contract_tools: ContractTools,
) -> None:
    code, output = contract_tools.run(
        {"openapi.json": _sse_contract(), "use.ts": SSE_USE}, GENERATE.format(extra="use.ts")
    )
    assert code == 0, output

    code, output = contract_tools.run(
        {"openapi.json": _sse_contract(), "use.ts": SSE_MISUSE}, GENERATE.format(extra="use.ts")
    )
    assert code != 0, output
    # Both branches are typed: the JSON event id and the stream text.
    assert "use.ts(3," in output, output
    assert "use.ts(4," in output, output
