"""Recent sign-in failures per e-mail address, kept in memory (one API process, OD-21).

The progressive delay before a failed sign-in answers must not depend on
whether the account exists, or the delay itself would tell (NFR-SC-01). So it
is driven by this counter, keyed by a peppered hash of the normalised e-mail
and counted the same for unknown, inactive and active accounts. The account
lockout stays in the database (``platform.record_login_result``); this only
decides how long to wait. The map is bounded: the oldest entries go first.
"""

from __future__ import annotations

import time
from collections import OrderedDict
from collections.abc import Callable
from typing import Final

WINDOW_S: Final = 3600.0
MAX_KEYS: Final = 50_000


class FailureCounter:
    def __init__(
        self,
        *,
        window_s: float = WINDOW_S,
        max_keys: int = MAX_KEYS,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self._window_s = window_s
        self._max_keys = max_keys
        self._clock = clock
        self._entries: OrderedDict[str, tuple[int, float]] = OrderedDict()

    def __len__(self) -> int:
        return len(self._entries)

    def fail(self, key: str) -> int:
        """Count one failure for ``key``; returns the failures within the window."""
        now = self._clock()
        count, last = self._entries.pop(key, (0, now))
        count = 1 if now - last > self._window_s else count + 1
        self._entries[key] = (count, now)
        while len(self._entries) > self._max_keys:
            self._entries.popitem(last=False)
        return count

    def clear(self, key: str) -> None:
        self._entries.pop(key, None)
