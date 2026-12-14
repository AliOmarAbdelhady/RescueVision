"""The bounded parts of sign-in: the failure counter, the hashing queue, the
after-response jobs, and the input base (step 2.2 review, L_test.md)."""

from __future__ import annotations

import asyncio
import io
import re
import threading
import time

import pytest
from pydantic import ValidationError
from rescuevision_api.core.background import BackgroundRunner
from rescuevision_api.core.errors import UnavailableError
from rescuevision_api.core.inputs import StrictInput
from rescuevision_api.core.passwords import PasswordHasher
from rescuevision_api.core.throttle import FailureCounter
from rescuevision_api.identity.router import EMAIL_PATTERN
from rescuevision_api.identity.service import MAX_DELAY_S, failure_delay

# --- FailureCounter ------------------------------------------------------------------


class _Clock:
    def __init__(self) -> None:
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now


def test_failures_count_within_the_window_and_restart_after_it() -> None:
    clock = _Clock()
    counter = FailureCounter(window_s=60, clock=clock)
    assert [counter.fail("k") for _ in range(3)] == [1, 2, 3]
    clock.now += 61
    assert counter.fail("k") == 1


def test_clearing_forgets_the_key() -> None:
    counter = FailureCounter()
    counter.fail("k")
    counter.clear("k")
    counter.clear("never seen")
    assert counter.fail("k") == 1


def test_the_counter_is_bounded_and_drops_the_oldest_first() -> None:
    counter = FailureCounter(max_keys=2)
    counter.fail("a")
    counter.fail("b")
    counter.fail("a")  # "a" is now the most recent
    counter.fail("c")
    assert len(counter) == 2
    assert counter.fail("a") == 3
    assert counter.fail("b") == 1  # "b" was dropped


# --- PasswordHasher queue (B13) --------------------------------------------------------


async def test_at_most_max_concurrent_hashes_run_at_once(monkeypatch: pytest.MonkeyPatch) -> None:
    hasher = PasswordHasher(max_concurrent=2)
    running = 0
    peak = 0
    lock = threading.Lock()

    def slow_hash(_password: str) -> str:
        nonlocal running, peak
        with lock:
            running += 1
            peak = max(peak, running)
        time.sleep(0.05)
        with lock:
            running -= 1
        return "hashed"

    monkeypatch.setattr(hasher._hash, "hash", slow_hash)  # the work itself, not the cap
    assert await asyncio.gather(*(hasher.hash("p") for _ in range(6))) == ["hashed"] * 6
    assert peak == 2


async def test_a_full_queue_is_refused_at_once_with_503() -> None:
    hasher = PasswordHasher(max_concurrent=1, max_waiting=0, wait_timeout_s=5)
    async with hasher._slot():
        started = time.perf_counter()
        with pytest.raises(UnavailableError) as caught:
            await hasher.hash("p")
    assert time.perf_counter() - started < 1
    assert caught.value.headers["Retry-After"] == "2"


async def test_a_long_wait_for_a_slot_ends_with_503() -> None:
    hasher = PasswordHasher(max_concurrent=1, max_waiting=4, wait_timeout_s=0.05)
    async with hasher._slot():
        with pytest.raises(UnavailableError):
            await hasher.verify("p", None)
    # The slot and the queue are free again afterwards.
    ok, _ = await hasher.verify("p", None)
    assert ok is False


# --- BackgroundRunner ------------------------------------------------------------------


async def test_jobs_run_after_the_caller_returns() -> None:
    runner = BackgroundRunner()
    done: list[str] = []

    async def job() -> None:
        done.append("ran")

    assert runner.spawn("job", job)
    assert done == []
    await runner.wait()
    assert done == ["ran"]
    assert runner.pending == 0


async def test_too_many_running_jobs_are_dropped(log_stream: io.StringIO) -> None:
    runner = BackgroundRunner(max_pending=1)
    release = asyncio.Event()

    async def blocked() -> None:
        await release.wait()

    assert runner.spawn("first", blocked)
    assert not runner.spawn("second", blocked)
    assert "background_job_dropped" in log_stream.getvalue()
    release.set()
    await runner.wait()


async def test_a_failing_or_slow_job_is_logged_and_stopped(log_stream: io.StringIO) -> None:
    runner = BackgroundRunner(timeout_s=0.05)

    async def broken() -> None:
        msg = "secret detail"
        raise RuntimeError(msg)

    async def forever() -> None:
        await asyncio.Event().wait()

    runner.spawn("broken", broken)
    runner.spawn("forever", forever)
    await runner.wait()
    logged = log_stream.getvalue()
    assert logged.count("background_job_failed") == 2
    assert runner.pending == 0


async def test_closing_cancels_what_is_still_running() -> None:
    runner = BackgroundRunner()
    cancelled = asyncio.Event()

    async def forever() -> None:
        try:
            await asyncio.Event().wait()
        finally:
            cancelled.set()

    runner.spawn("forever", forever)
    await asyncio.sleep(0)
    await runner.close()
    assert cancelled.is_set()
    assert runner.pending == 0


# --- StrictInput -----------------------------------------------------------------------


class _Body(StrictInput):
    name: str
    tags: list[str] = []
    labels: dict[str, str] = {}
    count: int = 0


@pytest.mark.parametrize(
    "body",
    [
        {"name": "a\x00b"},
        {"name": "line\nbreak"},
        {"name": "tab\there"},
        {"name": "del\x7f"},
        {"name": "ok", "tags": ["fine", "bad\x01"]},
        {"name": "ok", "labels": {"k\x00": "v"}},
        {"name": "ok", "labels": {"k": "v\x1f"}},
        {"name": "ok", "unknown": 1},
    ],
)
def test_strict_input_refuses_control_characters_and_unknown_fields(
    body: dict[str, object],
) -> None:
    with pytest.raises(ValidationError):
        _Body.model_validate(body)


def test_strict_input_accepts_ordinary_text_in_any_script() -> None:
    body = _Body.model_validate(
        {"name": "إنقاذ — rescue 🚑", "tags": ["a b"], "labels": {"k": "v"}, "count": 2}
    )
    assert body.name.startswith("إنقاذ")


@pytest.mark.parametrize("failures", [9, 10, 20, 1028, 10_000, 10**9])
def test_the_delay_never_overflows_and_stays_at_the_maximum(failures: int) -> None:
    # N1: a counter in the thousands once raised OverflowError (a 500).
    assert failure_delay(failures) == MAX_DELAY_S


def test_the_delay_grows_from_half_a_second() -> None:
    assert [failure_delay(n) for n in range(1, 10)] == [0, 0, 0, 0.5, 1, 2, 4, 8, 8]


@pytest.mark.parametrize(
    "address",
    ["o'brien+ops@example.test", "a.b-c_d@sub-domain.example.test", "X@EXAMPLE.TEST"],
)
def test_ordinary_ascii_addresses_match_the_pattern(address: str) -> None:
    assert re.fullmatch(EMAIL_PATTERN, address)


@pytest.mark.parametrize(
    "address",
    [
        "adm\u0130n@example.test",
        "stra\u00dfe@example.test",
        "a@b\u00fccher.test",
        "a b@example.test",
        "a@-",
    ],
)
def test_non_ascii_or_malformed_addresses_do_not(address: str) -> None:
    assert re.fullmatch(EMAIL_PATTERN, address) is None
