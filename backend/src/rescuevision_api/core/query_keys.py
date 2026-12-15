"""Unknown query keys are invalid input on every route (B2, X2).

A route whose query is a ``StrictInput`` model already refuses a key it does
not declare; a route with plain query parameters, or none, used to ignore it.
``refuse_unknown_query_keys`` is an app-level dependency that gives every
route the same rule, computed from the route's own declared query parameters
(no per-route list), so the answer is the usual 422 ``invalid_input`` with a
``query`` field error.

App-level dependencies run before a route's own, so an unknown key is refused
before authentication. That tells a caller nothing new: every route's query
names are published in the generated clients.
"""

from __future__ import annotations

import types
from typing import Any, Union, get_args, get_origin

from fastapi import Request
from fastapi.dependencies.models import Dependant
from fastapi.exceptions import RequestValidationError
from fastapi.routing import APIRoute
from pydantic import BaseModel

# The validation handler reports at most 50 field errors.
_MAX_REPORTED = 50


def _models(annotation: Any) -> list[type[BaseModel]]:
    if isinstance(annotation, type) and issubclass(annotation, BaseModel):
        return [annotation]
    if get_origin(annotation) in (Union, types.UnionType):
        return [m for arg in get_args(annotation) for m in _models(arg)]
    return []


def declared_query_keys(dependant: Dependant) -> frozenset[str]:
    """The query keys a route accepts, from its parameters and its dependencies."""
    keys: set[str] = set()
    pending = [dependant]
    while pending:
        current = pending.pop()
        for field in current.query_params:
            models = _models(field.field_info.annotation)
            if not models:
                keys.add(field.alias)
            for model in models:
                keys.update(info.alias or name for name, info in model.model_fields.items())
        pending.extend(current.dependencies)
    return frozenset(keys)


_KEYS: dict[int, tuple[APIRoute, frozenset[str]]] = {}


def _allowed(route: APIRoute) -> frozenset[str]:
    # Routes compare by value, not identity, so they cannot be dict keys; the
    # route is kept in the entry so its id is never reused while cached.
    cached = _KEYS.get(id(route))
    if cached is None or cached[0] is not route:
        cached = (route, declared_query_keys(route.dependant))
        _KEYS[id(route)] = cached
    return cached[1]


async def refuse_unknown_query_keys(request: Request) -> None:
    """Refuse query keys the matched route does not declare."""
    route = request.scope.get("route")
    if not isinstance(route, APIRoute):
        return
    unknown = sorted(set(request.query_params) - _allowed(route))
    if unknown:
        raise RequestValidationError(
            [
                {
                    "loc": ("query", key),
                    "type": "extra_forbidden",
                    "msg": "Extra inputs are not permitted",
                }
                for key in unknown[:_MAX_REPORTED]
            ]
        )
