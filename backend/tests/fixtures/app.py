"""Settings and app builders for tests. Nothing here touches the network (T3)."""

from __future__ import annotations

from collections.abc import Awaitable, Callable, Mapping

from fastapi import FastAPI
from pydantic import SecretStr
from rescuevision_api.core.clock import Clock
from rescuevision_api.core.email import EmailSender
from rescuevision_api.core.health import Probe
from rescuevision_api.core.settings import Settings
from rescuevision_api.main import create_app

# Port 1 on the loopback refuses connections at once: a dependency that is down.
DOWN_DSN = "postgresql+asyncpg://rv_api:not-used@127.0.0.1:1/rescuevision"
DOWN_S3 = "http://127.0.0.1:1"
CONSOLE_ORIGIN = "https://console.rescuevision.test"


def make_settings(**overrides: object) -> Settings:
    values: dict[str, object] = {
        "environment": "test",
        "database_url_app": SecretStr(DOWN_DSN),
        "database_url_citizen": SecretStr(DOWN_DSN),
        "database_url_worker": SecretStr(DOWN_DSN),
        "session_token_pepper": SecretStr("p" * 16 + "q" * 16),
        "cursor_signing_key": SecretStr("c" * 16 + "k" * 16),
        "otp_pepper": SecretStr("o" * 16 + "t" * 16),
        "s3_endpoint_url": DOWN_S3,
        "s3_bucket": "rescuevision",
        "s3_access_key_id": SecretStr("test-access-key"),
        "s3_secret_access_key": SecretStr("test-secret-key"),
        "console_origin": CONSOLE_ORIGIN,
        "readiness_timeout_s": 0.5,
        "max_request_body_bytes": 2048,
    }
    values.update(overrides)
    return Settings.model_validate(values)


async def ok_probe() -> None:
    return None


def build_app(
    settings: Settings,
    probes: Mapping[str, Probe] | None = None,
    *,
    clock: Clock | None = None,
    email: EmailSender | None = None,
    sleep: Callable[[float], Awaitable[None]] | None = None,
) -> FastAPI:
    return create_app(settings, probes=probes, clock=clock, email=email, sleep=sleep)
