"""Rule C1: the committed contract is exactly what the code serves."""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from fastapi import FastAPI
from pydantic import BaseModel
from rescuevision_api import openapi
from rescuevision_api.main import build_routes

from tests.fixtures.app import build_app, make_settings
from tests.fixtures.contract_tools import CONTRACT, RELEASED_CONTRACT


def test_the_committed_contract_matches_the_code(capsys: pytest.CaptureFixture[str]) -> None:
    assert openapi.main(["--check", str(CONTRACT)]) == 0, capsys.readouterr().err


def test_the_contract_is_the_one_the_running_app_serves() -> None:
    served = build_app(make_settings()).openapi()
    assert served == openapi.document()


def test_production_serves_no_contract_or_docs() -> None:
    app = build_app(make_settings(environment="production"))
    assert app.openapi_url is None
    assert app.docs_url is None


def test_the_released_baseline_is_a_rendered_contract() -> None:
    """The C4 baseline is written by the same renderer, so diffs stay readable."""
    text = RELEASED_CONTRACT.read_text(encoding="utf-8")
    assert openapi.render(json.loads(text)) == text


def test_writing_then_checking_round_trips(tmp_path: Path) -> None:
    target = tmp_path / "openapi.json"
    assert openapi.main([str(target)]) == 0
    assert target.read_text(encoding="utf-8") == openapi.render(openapi.document())
    assert openapi.main(["--check", str(target)]) == 0


def test_a_missing_contract_fails_the_check(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    assert openapi.main(["--check", str(tmp_path / "absent.json")]) == 1
    assert "is missing" in capsys.readouterr().err


class _CaseV1(BaseModel):
    id: str
    status: str


class _CaseV2(BaseModel):
    id: str


def _app_returning(model: type[BaseModel]) -> FastAPI:
    app = build_routes()

    @app.get("/api/v1/cases/{case_id}", response_model=model)
    async def read_case(case_id: str) -> dict[str, str]:
        return {"id": case_id}

    return app


def test_changing_a_response_model_without_regenerating_fails(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    target = tmp_path / "openapi.json"
    monkeypatch.setattr(openapi, "build_routes", lambda: _app_returning(_CaseV1))
    assert openapi.main([str(target)]) == 0
    assert openapi.main(["--check", str(target)]) == 0

    monkeypatch.setattr(openapi, "build_routes", lambda: _app_returning(_CaseV2))
    assert openapi.main(["--check", str(target)]) == 1
    assert "differs from the code (rule C1)" in capsys.readouterr().err
