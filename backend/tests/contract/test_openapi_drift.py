"""Rule C1: the committed contract is exactly what the code serves."""

from __future__ import annotations

import json
from pathlib import Path

import httpx
import pytest
from asgi_lifespan import LifespanManager
from fastapi import FastAPI
from pydantic import BaseModel
from rescuevision_api import openapi
from rescuevision_api.core.inputs import BBox
from rescuevision_api.main import build_routes

from tests.fixtures.app import build_app, make_settings, ok_probe
from tests.fixtures.contract_tools import CONTRACT, RELEASED_CONTRACT


def test_the_committed_contract_matches_the_code(capsys: pytest.CaptureFixture[str]) -> None:
    assert openapi.main(["--check", str(CONTRACT)]) == 0, capsys.readouterr().err


def test_viewports_use_one_bounded_query_string_and_keep_the_public_model() -> None:
    doc = openapi.document()
    assert doc["components"]["schemas"]["BBox"]["type"] == "object"
    paths = set()
    for path, item in doc["paths"].items():
        for parameter in item.get("get", {}).get("parameters", []):
            if parameter["in"] == "query" and parameter["name"] == "bbox":
                paths.add(path)
                choices = parameter["schema"]["anyOf"]
                assert [option.get("type") for option in choices] == ["string", "null"], path
                assert choices[0]["maxLength"] == 100, path
                if path.endswith(("/hazards", "/alerts")):
                    example = choices[0]["examples"][0]
                    assert BBox.parse(example).min_lon == 31.23
    root = "/api/v1/incidents/{incident_id}"
    assert {f"{root}/hazards", f"{root}/alerts"} <= paths


ENVIRONMENTS = ("development", "test", "production")


@pytest.mark.parametrize("environment", ENVIRONMENTS)
def test_the_contract_is_the_one_the_app_has_in_every_environment(environment: str) -> None:
    # Production does not serve the document, but its routes must still match it.
    served = build_app(make_settings(environment=environment)).openapi()
    assert served == openapi.document()


@pytest.mark.parametrize("environment", ["development", "test"])
async def test_the_contract_is_served_over_http_through_the_middleware(environment: str) -> None:
    app = build_app(make_settings(environment=environment), {"database": ok_probe})
    async with (
        LifespanManager(app) as manager,
        httpx.AsyncClient(
            transport=httpx.ASGITransport(app=manager.app), base_url="https://test"
        ) as http,
    ):
        response = await http.get("/api/v1/openapi.json")
    assert response.status_code == 200
    assert response.json() == openapi.document()


async def test_production_serves_no_contract_or_docs() -> None:
    app = build_app(make_settings(environment="production"), {"database": ok_probe})
    assert app.openapi_url is None
    assert app.docs_url is None
    assert app.redoc_url is None
    assert app.swagger_ui_oauth2_redirect_url is None
    async with (
        LifespanManager(app) as manager,
        httpx.AsyncClient(
            transport=httpx.ASGITransport(app=manager.app), base_url="https://test"
        ) as http,
    ):
        for path in ("/api/v1/openapi.json", "/api/v1/docs", "/redoc", "/docs/oauth2-redirect"):
            assert (await http.get(path)).status_code == 404, path


def test_the_contract_keeps_non_ascii_text_readable() -> None:
    assert '"إنقاذ"' in openapi.render({"x": "إنقاذ"})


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
