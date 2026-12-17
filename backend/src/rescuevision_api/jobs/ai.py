"""C3 private inference contract and B10 bounded, idempotent inference calls."""

import asyncio
import secrets
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from datetime import timedelta
from typing import Annotated, Literal, Self
from uuid import UUID

import httpx
from pydantic import AwareDatetime, Field, ValidationError, model_validator

from rescuevision_api.core.clock import Clock, SystemClock
from rescuevision_api.core.inputs import StrictInput

Service = Literal["ai-damage", "ai-vision", "ai-embed"]
Failure = Literal[
    "unknown_model", "digest_mismatch", "bad_input", "unit_mismatch", "timeout", "overloaded"
]
Digest = Annotated[str, Field(pattern=r"^[a-f0-9]{64}$")]
Label = Annotated[str, Field(min_length=1, max_length=100, pattern=r"\S")]
Unit = Annotated[float, Field(strict=True, ge=0, le=1, allow_inf_nan=False)]
MAX_BYTES = 2 * 1024 * 1024
ATTEMPTS = 3
TRIP_AFTER = 3
COOLDOWN_NS = 30_000_000_000
TRANSIENT = {502, 503, 504}
ROUTES: dict[Service, str] = {
    "ai-damage": "http://ai-damage:8000/infer",
    "ai-vision": "http://ai-vision:8000/infer",
    "ai-embed": "http://ai-embed:8000/infer",
}


class Inference(StrictInput):
    job_id: UUID
    tile_id: UUID
    input_key: Annotated[
        str,
        Field(
            max_length=512, pattern=r"^incidents/([a-zA-Z0-9_-]+/)*[a-zA-Z0-9_-][a-zA-Z0-9._-]*$"
        ),
    ]
    input_sha256: Digest
    crs: Annotated[str, Field(pattern=r"^EPSG:[1-9][0-9]{2,5}$")]
    units: Literal["m"]
    gsd_m: Annotated[float, Field(strict=True, gt=0, le=10000, allow_inf_nan=False)]
    model: Label
    model_version: Label
    model_digest: Digest
    deadline: AwareDatetime

    @model_validator(mode="after")
    def utc(self) -> Self:
        if self.deadline.utcoffset() != timedelta(0):
            msg = "an absolute UTC deadline is required"
            raise ValueError(msg)
        return self


class Provenance(StrictInput):
    model: Label
    version: Label
    digest: Digest
    latency_ms: Annotated[int, Field(strict=True, ge=0, le=3600000)]


class Damage(StrictInput):
    kind: Literal["damage"]
    confidence: Unit
    probabilities: tuple[Unit, Unit, Unit, Unit]
    grade: Literal["NO_DAMAGE", "MINOR", "MAJOR", "DESTROYED", "UNCLASSIFIED"]
    bbox: tuple[Unit, Unit, Unit, Unit]


class Detection(StrictInput):
    kind: Literal["person"]
    visibility: Literal["FULL", "PARTIAL", "HEAD_ONLY", "LIMBS_ONLY"]
    posture: Literal["STANDING", "SITTING", "LYING", "UNKNOWN"]
    lon: Annotated[float, Field(ge=-180, le=180, allow_inf_nan=False)]
    lat: Annotated[float, Field(ge=-90, le=90, allow_inf_nan=False)]
    error_m: Annotated[float, Field(gt=0, le=10000, allow_inf_nan=False)]
    confidence: Unit
    bbox: tuple[Unit, Unit, Unit, Unit]
    track: Annotated[int, Field(ge=0, le=2147483647)] | None = None


class Embedding(StrictInput):
    kind: Literal["embedding"]
    confidence: Unit
    vector: Annotated[
        list[Annotated[float, Field(strict=True, allow_inf_nan=False, ge=-1e6, le=1e6)]],
        Field(min_length=768, max_length=768),
    ]


class Reply(StrictInput):
    job_id: UUID
    tile_id: UUID
    provenance: Provenance | None = None
    results: Annotated[list[Damage | Detection | Embedding], Field(max_length=1024)] | None = None
    failure: Failure | None = None

    @model_validator(mode="after")
    def outcome(self) -> Self:
        if self.failure is not None:
            if self.results is not None:
                msg = "a failure cannot include predictions"
                raise ValueError(msg)
            return self
        if self.results is None or self.provenance is None:
            msg = "a successful reply requires predictions and provenance"
            raise ValueError(msg)
        for result in self.results:
            if isinstance(result, Damage) and abs(sum(result.probabilities) - 1) > 0.001:
                msg = "damage probabilities must sum to one"
                raise ValueError(msg)
            if isinstance(result, (Damage, Detection)):
                left, top, right, bottom = result.bbox
                if left >= right or top >= bottom:
                    msg = "invalid normalized bounding box"
                    raise ValueError(msg)
        return self


class UnavailableError(Exception):
    """Do not submit new work while the service is unavailable."""


class ContractError(Exception):
    """A response cannot be trusted or interpreted."""


@dataclass(slots=True)
class Breaker:
    failures: int = 0
    reopen_at: int = 0
    probing: bool = False

    def admit(self, now: int) -> None:
        if self.probing or now < self.reopen_at:
            raise UnavailableError
        self.probing = bool(self.reopen_at)

    def fail(self, now: int) -> None:
        self.failures += 1
        if self.failures >= TRIP_AFTER:
            self.reopen_at = now + COOLDOWN_NS

    def reset(self) -> None:
        self.failures = 0
        self.reopen_at = 0


def _validate(service: Service, request: Inference, reply: Reply) -> None:
    if (request.job_id, request.tile_id) != (reply.job_id, reply.tile_id):
        raise ContractError
    if reply.failure:
        return
    expected = (request.model, request.model_version, request.model_digest)
    p = reply.provenance
    if not p or (p.model, p.version, p.digest) != expected:
        raise ContractError
    kind = {"ai-damage": "damage", "ai-vision": "person", "ai-embed": "embedding"}[service]
    results = reply.results or []
    if any(row.kind != kind for row in results) or (service == "ai-embed" and len(results) != 1):
        raise ContractError


async def _read(response: httpx.Response) -> Reply:
    if response.status_code in TRANSIENT:
        raise UnavailableError
    if (
        response.status_code != 200
        or response.headers.get("content-type", "").split(";")[0] != "application/json"
    ):
        raise ContractError
    if response.headers.get("content-encoding", "identity") != "identity":
        raise ContractError
    data = bytearray()
    async for part in response.aiter_bytes():
        if len(data) + len(part) > MAX_BYTES:
            raise ContractError
        data.extend(part)
    try:
        return Reply.model_validate_json(data)
    except ValidationError as exc:
        raise ContractError from exc


@dataclass(slots=True)
class Client:
    http: httpx.AsyncClient
    clock: Clock = field(default_factory=SystemClock)
    sleep: Callable[[float], Awaitable[None]] = asyncio.sleep
    breakers: dict[Service, Breaker] = field(
        default_factory=lambda: {key: Breaker() for key in ROUTES}
    )

    async def infer(self, service: Service, request: Inference) -> Reply:
        remaining = (request.deadline - self.clock.now()).total_seconds()
        if remaining <= 0:
            raise UnavailableError
        breaker = self.breakers[service]
        breaker.admit(self.clock.monotonic_ns())
        try:
            async with asyncio.timeout(min(remaining, 60.0)):
                reply = await self._send(service, request)
        except (TimeoutError, UnavailableError) as exc:
            breaker.fail(self.clock.monotonic_ns())
            raise UnavailableError from exc
        except ContractError:
            breaker.fail(self.clock.monotonic_ns())
            raise
        else:
            breaker.reset()
            return reply
        finally:
            breaker.probing = False

    async def _send(self, service: Service, request: Inference) -> Reply:
        payload = request.model_dump_json().encode()
        for attempt in range(ATTEMPTS):
            if self.clock.now() >= request.deadline:
                raise UnavailableError
            try:
                async with self.http.stream(
                    "POST",
                    ROUTES[service],
                    content=payload,
                    follow_redirects=False,
                    headers={"Content-Type": "application/json", "Accept-Encoding": "identity"},
                    timeout=httpx.Timeout(connect=2, read=15, write=3, pool=2),
                ) as response:
                    reply = await _read(response)
                _validate(service, request, reply)
            except (httpx.ConnectError, httpx.TimeoutException, UnavailableError) as exc:
                if attempt + 1 == ATTEMPTS:
                    raise UnavailableError from exc
                await self.sleep((2**attempt) * (50 + secrets.randbelow(51)) / 1000)
            except httpx.HTTPError as exc:
                raise ContractError from exc
            else:
                if self.clock.now() >= request.deadline:
                    raise UnavailableError
                return reply
        raise UnavailableError
