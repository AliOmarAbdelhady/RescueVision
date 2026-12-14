"""Rules C1 and C4 with the real tools (``contracts/tools``):

- ``oasdiff breaking`` between the released baseline and the current contract;
- the TypeScript client generates from the contract and compiles under ``--strict``.

Each gate is also shown to fail on a bad input, so a pass means something.
"""

from __future__ import annotations

from typing import Literal

from fastapi import FastAPI
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from rescuevision_api import openapi
from rescuevision_api.main import build_routes

from tests.fixtures.contract_tools import CONTRACT, RELEASED_CONTRACT, ContractTools

BREAKING = "oasdiff breaking base.json revision.json --fail-on WARN --format text"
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


class _CaseAddedField(BaseModel):
    id: str
    status: Literal["OPEN", "CLOSED"]
    note: str | None = None
    triage: str | None = None


def _contract(model: type[BaseModel]) -> str:
    app = build_routes()

    @app.get("/api/v1/cases/{case_id}", response_model=model)
    async def read_case(case_id: str) -> dict[str, str]:
        return {"id": case_id}

    return openapi.render(openapi.document(app))


def _sse_contract() -> str:
    """The catch-up route of docs/backend-plan/05: JSON or an event stream."""
    app: FastAPI = build_routes()

    @app.get(
        "/api/v1/incidents/{incident_id}/events",
        response_model=None,
        responses={
            200: {
                "content": {
                    "application/json": {"schema": {"type": "array", "items": {"type": "object"}}},
                    "text/event-stream": {"schema": {"type": "string"}},
                },
                "description": "Missed events as JSON, or a live stream.",
            }
        },
    )
    async def events(incident_id: str) -> JSONResponse:
        return JSONResponse([])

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


SSE_USE = """\
import type { paths } from "./schema";
type Ok = paths["/api/v1/incidents/{incident_id}/events"]["get"]["responses"][200]["content"];
export const asJson: Ok["application/json"] = [];
export const asStream: Ok["text/event-stream"] = "id: 1\\n";
"""


def test_a_json_or_event_stream_response_generates_both_types(
    contract_tools: ContractTools,
) -> None:
    code, output = contract_tools.run(
        {"openapi.json": _sse_contract(), "use.ts": SSE_USE}, GENERATE.format(extra="use.ts")
    )
    assert code == 0, output
