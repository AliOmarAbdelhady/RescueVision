"""An injectable clock, so time-dependent rules (idle sessions, stale positions,
one-time-code expiry) can be tested at their exact boundaries (T2, T3)."""

from __future__ import annotations

import time
from datetime import UTC, datetime, timedelta
from typing import Final, Protocol

# Where a FixedClock's monotonic count starts (any value works; not zero).
_FIXED_MONOTONIC_START: Final = 10**15


class Clock(Protocol):
    def now(self) -> datetime:
        """The current time, always timezone-aware UTC."""
        ...

    def monotonic_ns(self) -> int:
        """Nanoseconds on a clock that never jumps, for measuring elapsed time."""
        ...


class SystemClock:
    def now(self) -> datetime:
        return datetime.now(UTC)

    def monotonic_ns(self) -> int:
        return time.monotonic_ns()


class FixedClock:
    """A clock that moves only when a test moves it."""

    def __init__(self, start: datetime) -> None:
        if start.tzinfo is None or start.utcoffset() != timedelta(0):
            msg = "FixedClock needs a UTC-aware start time"
            raise ValueError(msg)
        self._now = start
        self._monotonic = _FIXED_MONOTONIC_START

    def now(self) -> datetime:
        return self._now

    def monotonic_ns(self) -> int:
        return self._monotonic

    def advance(self, delta: timedelta) -> None:
        if delta < timedelta(0):
            msg = "a clock never moves backwards"
            raise ValueError(msg)
        self._now += delta
        self._monotonic += delta // timedelta(microseconds=1) * 1000
