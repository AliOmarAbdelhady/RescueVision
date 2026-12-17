"""B10 and C3. No real model, secrets or network access."""

import json
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import httpx
import pytest
from pydantic import ValidationError
from rescuevision_api.core.clock import FixedClock
from rescuevision_api.jobs import ai

from tests.fixtures.inference import CONTRACT, InferenceService, golden


def clock() -> FixedClock:
    return FixedClock(datetime(2030, 1, 1, tzinfo=UTC))


def test_contract_schemas_and_object_keys() -> None:
    for name, model in (("inference", ai.Inference), ("reply", ai.Reply)):
        assert (
            json.loads((CONTRACT / f"{name}.schema.json").read_bytes()) == model.model_json_schema()
        )
    for key in ("https://example.org/file", "incidents/../other", "incidents/file?signature=x"):
        with pytest.raises(ValidationError):
            ai.Inference.model_validate({**golden().model_dump(), "input_key": key})


@pytest.mark.parametrize("service", ["ai-damage", "ai-vision", "ai-embed"])
async def test_golden_request_with_typed_response(service: ai.Service) -> None:
    fake = InferenceService()
    async with httpx.AsyncClient(transport=httpx.MockTransport(fake)) as http:
        answer = await ai.Client(http, clock()).infer(service, golden())
        assert answer.results
        assert fake.requests == [golden()]


async def test_transient_retries_and_half_open_recovery() -> None:
    fake = InferenceService(statuses=[502, 503, 504] * 3)
    now = clock()
    delays = []

    async def pause(delay: float) -> None:
        delays.append(delay)
        now.advance(timedelta(seconds=delay))

    async with httpx.AsyncClient(transport=httpx.MockTransport(fake)) as http:
        client = ai.Client(http, now, pause)
        for _ in range(4):
            with pytest.raises(ai.UnavailableError):
                await client.infer("ai-damage", golden())
        assert fake.requests == [golden()] * 9
        assert len(delays) == 6
        assert all(0.05 <= delay <= 0.2 for delay in delays)
        assert (await client.infer("ai-vision", golden())).results
        now.advance(timedelta(seconds=31))
        fresh = golden().model_copy(update={"deadline": now.now() + timedelta(seconds=1)})
        assert (await client.infer("ai-damage", fresh)).results
        assert not client.breakers["ai-damage"].failures


async def test_deadline_prevents_another_attempt() -> None:
    fake = InferenceService(statuses=[503])
    now = clock()

    async def pause(_delay: float) -> None:
        now.advance(timedelta(seconds=11))

    async with httpx.AsyncClient(transport=httpx.MockTransport(fake)) as http:
        client = ai.Client(http, now, pause)
        with pytest.raises(ai.UnavailableError):
            await client.infer("ai-damage", golden())
        with pytest.raises(ai.UnavailableError):
            await client.infer("ai-damage", golden())
        assert fake.requests == [golden()]


@pytest.mark.parametrize("status", [301, 400, 401, 429, 500])
async def test_no_retry_for_other_statuses(status: int) -> None:
    fake = InferenceService(statuses=[status])
    async with httpx.AsyncClient(transport=httpx.MockTransport(fake)) as http:
        with pytest.raises(ai.ContractError):
            await ai.Client(http, clock()).infer("ai-damage", golden())
        assert len(fake.requests) == 1


@pytest.mark.parametrize(
    "changes",
    [
        {"tile_id": str(uuid4())},
        {"job_id": str(uuid4())},
        {"provenance": None},
        {"provenance": {"model": "fixture", "version": "v1", "digest": "c" * 64, "latency_ms": 0}},
        {"failure": "unknown_model"},
        {"results": [{"kind": "person", "bbox": [0, 0, 1, 1], "confidence": 1}]},
        {
            "results": [
                {
                    "kind": "damage",
                    "grade": "MAJOR",
                    "probabilities": [0.05, 0.1, 0.8, 0.05],
                    "bbox": [1, 1, 0, 0],
                    "confidence": 1,
                }
            ]
        },
    ],
)
async def test_invalid_or_unrelated_results_are_refused(changes: dict[str, object]) -> None:
    fake = InferenceService(changes=changes)
    async with httpx.AsyncClient(transport=httpx.MockTransport(fake)) as http:
        with pytest.raises(ai.ContractError):
            await ai.Client(http, clock()).infer("ai-damage", golden())
        assert len(fake.requests) == 1


async def test_typed_failure_never_returns_predictions() -> None:
    fake = InferenceService(
        changes={"failure": "digest_mismatch", "results": None, "provenance": None}
    )
    async with httpx.AsyncClient(transport=httpx.MockTransport(fake)) as http:
        reply = await ai.Client(http, clock()).infer("ai-damage", golden())
        assert reply.failure == "digest_mismatch"
        assert reply.results is None
