"""The injectable clock (T3)."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta, timezone

import pytest
from asgi_lifespan import LifespanManager
from rescuevision_api.core.clock import FixedClock, SystemClock

from tests.conftest import FIXED_NOW
from tests.fixtures.app import build_app, make_settings


def test_the_clock_fixture_is_fixed(clock: FixedClock) -> None:
    assert clock.now() == FIXED_NOW
    assert clock.now() == clock.now()


def test_a_fixed_clock_moves_only_forward(clock: FixedClock) -> None:
    clock.advance(timedelta(minutes=29, seconds=59))
    assert clock.now() == FIXED_NOW + timedelta(minutes=29, seconds=59)
    with pytest.raises(ValueError, match="backwards"):
        clock.advance(timedelta(seconds=-1))


@pytest.mark.parametrize(
    "start",
    [FIXED_NOW.replace(tzinfo=None), FIXED_NOW.astimezone(timezone(timedelta(hours=2)))],
)
def test_a_fixed_clock_needs_utc(start: datetime) -> None:
    with pytest.raises(ValueError, match="UTC"):
        FixedClock(start)


def test_the_system_clock_is_utc_aware() -> None:
    now = SystemClock().now()
    assert now.tzinfo is UTC


async def test_the_app_uses_the_injected_clock_or_the_system_clock(clock: FixedClock) -> None:
    settings = make_settings()
    injected = build_app(settings, {}, clock=clock)
    default = build_app(settings, {})
    async with LifespanManager(injected), LifespanManager(default):
        assert injected.state.clock is clock
        assert isinstance(default.state.clock, SystemClock)
