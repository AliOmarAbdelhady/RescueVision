"""Every request body refuses unknown fields, and the API answers no foreign origin.

A body model that silently accepted extra fields could let a caller send a
server-owned field (an id, an owning agency, a role, a status) and have a later
change start honouring it (OWASP API3, mass assignment). The guard here walks
every API route, so a new route with a lax body model fails at once.

The console and the API share one origin behind Caddy, so the API sends no
CORS headers at all: a browser on another site cannot read its answers.
"""

from __future__ import annotations

import types
from typing import Any, get_args, get_origin

import httpx
import pytest
from fastapi import FastAPI
from fastapi.routing import APIRoute, iter_route_contexts
from pydantic import BaseModel

from tests.fixtures.app import build_app, make_settings, ok_probe


def _app() -> FastAPI:
    return build_app(make_settings(environment="development"))


def _models_in(annotation: Any, seen: set[type[BaseModel]]) -> None:
    """Collects every Pydantic model reachable from a type, nested ones included."""
    if isinstance(annotation, type) and issubclass(annotation, BaseModel):
        if annotation in seen:
            return
        seen.add(annotation)
        for field in annotation.model_fields.values():
            _models_in(field.annotation, seen)
        return
    # Optional[X], X | None, list[X], Annotated[X, ...] and the like: look inside.
    if get_origin(annotation) is not None or isinstance(annotation, types.UnionType):
        for argument in get_args(annotation):
            _models_in(argument, seen)


def _body_models(app: FastAPI) -> dict[type[BaseModel], list[str]]:
    used_by: dict[type[BaseModel], list[str]] = {}
    for context in iter_route_contexts(app.routes):
        route = context.original_route
        path = context.path or ""
        if not (isinstance(route, APIRoute) and path.startswith("/api/")):
            continue
        for method in sorted(context.methods or ()):
            for param in route.dependant.body_params:
                found: set[type[BaseModel]] = set()
                _models_in(param.field_info.annotation, found)
                for model in found:
                    used_by.setdefault(model, []).append(f"{method} {path}")
    return used_by


def test_the_walk_finds_the_api_request_bodies() -> None:
    # Guards the guard: if route walking broke, the check below would pass on nothing.
    assert len(_body_models(_app())) >= 20


def test_every_request_body_model_refuses_unknown_fields() -> None:
    lax = {
        f"{model.__module__}.{model.__qualname__}": operations
        for model, operations in _body_models(_app()).items()
        if model.model_config.get("extra") != "forbid"
    }
    assert lax == {}


@pytest.mark.parametrize("method", ["GET", "OPTIONS"])
async def test_a_foreign_origin_gets_no_cors_permission(method: str) -> None:
    app = build_app(make_settings(), {"database": ok_probe, "storage": ok_probe})
    headers = {
        "Origin": "https://elsewhere.example",
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "authorization, content-type",
    }
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="https://test") as client:
        for path in ("/healthz", "/api/v1/me", "/api/v1/auth/login"):
            response = await client.request(method, path, headers=headers)
            allowed = {
                name for name in response.headers if name.lower().startswith("access-control-")
            }
            assert allowed == set(), f"{method} {path}"
