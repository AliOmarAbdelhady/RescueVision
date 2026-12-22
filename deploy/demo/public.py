"""Run the API for the public demo at /demo: the real service with fictional people.

It runs with production settings and no fixed sign-in code. One extra route opens a
session as one of the people below, so a visitor never needs a password. Used only by
deploy/demo/public.yaml, on its own database. Nothing here is imported by the application.
"""

import os
import re
import secrets
from collections.abc import Iterable
from typing import Any, Literal

import uvicorn
from fastapi import Request, Response
from pydantic import BaseModel, ConfigDict
from rescuevision_api.citizens import schemas as citizen
from rescuevision_api.core import tokens
from rescuevision_api.core.auth import AUTH_STATE_KEY, SESSION_COOKIE, AuthServices
from rescuevision_api.core.clock import SystemClock
from rescuevision_api.core.email import EmailMessage
from rescuevision_api.core.errors import InvalidInputError, UnavailableError, problem_response
from rescuevision_api.core.logging import configure_logging
from rescuevision_api.core.ratelimit import Hit, RateLimiter
from rescuevision_api.core.settings import load_settings
from rescuevision_api.identity import repository
from rescuevision_api.main import API_PREFIX, Replacements, create_app
from starlette.datastructures import Headers
from starlette.types import ASGIApp, Receive, Scope, Send

PEOPLE = {
    "government": "commander@gov.demo",
    "ems": "commander@ems.demo",
    "police": "commander@police.demo",
    "fire": "commander@fire.demo",
    "analyst": "analyst@gov.demo",
    "admin": "admin@platform.demo",
    "ambulance": "amb07@ems.demo",
    "rescue": "rsq02@fire.demo",
    "patrol": "pat11@police.demo",
}
# A lecture hall shares one address and a few accounts, so every budget is wider here.
CROWD = 40
# Visitors share the accounts, so nobody may change, lock or suspend one. Only the
# script that loads the demo data may sign in with a password.
CLOSED = [
    ("PATCH", r"/me"),
    ("POST", r"/me/mfa/.+"),
    ("PATCH", r"/users/[^/]+"),
    ("POST", r"/users/[^/]+/(suspend|reactivate|invitation)"),
    ("PATCH", r"/agencies/[^/]+"),
    ("POST", r"/auth/(login|mfa|password-reset|invitations).*"),
]
LOADER = os.environ["DEMO_LOADER"]


class Crowd(RateLimiter):
    def check(self, hits: Iterable[Hit]) -> float | None:
        return super().check([(rule, key, rate.times(CROWD)) for rule, key, rate in hits])


class Phones:
    """Keeps a code only until the same request reads it. No text or e-mail leaves the demo."""

    def __init__(self) -> None:
        self.codes: dict[str, str] = {}

    async def send(self, message: EmailMessage) -> None:
        return None

    async def send_code(self, phone: str, code: str, language: str) -> None:
        self.codes[phone] = code


class Enter(BaseModel):
    model_config = ConfigDict(extra="forbid")
    person: str
    client_type: Literal["WEB", "MOBILE"]


settings = load_settings()
configure_logging(settings.log_level)
phones = Phones()
app = create_app(
    settings,
    replacements=Replacements(email=phones, sms=phones, limiter=Crowd(SystemClock().monotonic_ns)),
)


class SharedAccounts:
    """Plain ASGI, so live event streams pass through untouched."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http":
            path = scope["path"].removeprefix(API_PREFIX)
            given = Headers(scope=scope).get("x-demo-loader", "")
            closed = any(
                scope["method"] == method and re.fullmatch(pattern, path)
                for method, pattern in CLOSED
            )
            if closed and not secrets.compare_digest(given.encode(), LOADER.encode()):
                await problem_response(403, "forbidden", None)(scope, receive, send)
                return
        await self.app(scope, receive, send)


app.add_middleware(SharedAccounts)


async def new_citizen(state: Any) -> dict[str, Any]:
    """Every visitor is a different citizen, so nobody sees another visitor's requests."""
    phone = f"+20100{secrets.randbelow(10_000_000):07d}"
    asked = await state.citizens.send(
        citizen.Send(phone=phone, preferred_language="en"),
        # The limit per address is for real phones. Here the edge counts visitors.
        f"10.{secrets.randbelow(256)}.{secrets.randbelow(256)}.{secrets.randbelow(256)}",
    )
    opened = await state.citizens.verify(
        citizen.CitizenVerify(
            challenge_id=asked.challenge_id, phone=phone, code=phones.codes.pop(phone)
        )
    )
    return {"access_token": opened.access_token, "expires_at": opened.expires_at}


@app.post(API_PREFIX + "/demo/enter")
async def enter(body: Enter, request: Request, response: Response) -> dict[str, Any]:
    state = request.app.state
    if body.person == "citizen":
        return {"session": await new_citizen(state)}
    if body.person not in PEOPLE:
        raise InvalidInputError("invalid_input")
    services: AuthServices = getattr(state, AUTH_STATE_KEY)
    async with services.db.pre_identity() as session:
        found = await repository.get_login(session, PEOPLE[body.person])
        if found is None or found.status != "ACTIVE":
            raise UnavailableError("unavailable")  # the demo data is being loaded again
        access = tokens.new_secret()
        refresh = tokens.new_secret() if body.client_type == "MOBILE" else None
        made = await repository.create_session(
            session,
            repository.SessionRequest(
                user_id=found.user_id,
                kind=body.client_type,
                access_hash=services.tokens.hash(access),
                refresh_hash=services.tokens.hash(refresh) if refresh else None,
                device="demo",
            ),
        )
    if body.client_type == "WEB":
        response.set_cookie(
            SESSION_COOKIE,
            tokens.compose(made.session_id, access),
            path="/",
            secure=True,
            httponly=True,
            samesite="lax",
        )
        return {"session": None}
    return {
        "session": {
            "client_type": "MOBILE",
            "access_token": tokens.compose(made.session_id, access),
            "refresh_token": tokens.compose(made.session_id, refresh or ""),
            "access_expires_at": made.access_expires_at,
            "expires_at": made.expires_at,
        }
    }


if __name__ == "__main__":
    uvicorn.run(
        app,
        host=settings.bind_host,
        port=settings.bind_port,
        log_config=None,
        access_log=False,
        proxy_headers=False,
        server_header=False,
        timeout_graceful_shutdown=int(settings.shutdown_grace_s),
    )
