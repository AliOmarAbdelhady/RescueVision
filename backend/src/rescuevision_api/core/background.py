"""Work that runs after the response, owned by the app rather than the connection.

Starlette's ``BackgroundTasks`` run on the request's connection before it reads
the next keep-alive request, so their duration is visible to the client (a
timing channel) and nothing bounds how many pile up. ``BackgroundRunner``
starts each job as its own task, refuses new jobs when ``max_pending`` are
already running, gives each job ``timeout_s``, logs failures (X1), and cancels
whatever is left when the app shuts down. Jobs that must survive a restart go
through the outbox and the worker instead (step 4.2).
"""

from __future__ import annotations

import asyncio
from collections.abc import Awaitable, Callable

from rescuevision_api.core.logging import get_logger

log = get_logger(__name__)


class BackgroundRunner:
    def __init__(self, *, max_pending: int = 100, timeout_s: float = 30.0) -> None:
        self._max_pending = max_pending
        self._timeout_s = timeout_s
        self._tasks: set[asyncio.Task[None]] = set()

    @property
    def pending(self) -> int:
        return len(self._tasks)

    def spawn(self, name: str, job: Callable[[], Awaitable[None]]) -> bool:
        """Start ``job``; False (and a warning) when too many jobs are running."""
        if len(self._tasks) >= self._max_pending:
            log.warning("background_job_dropped", job=name)
            return False
        task = asyncio.create_task(self._run(name, job), name=name)
        self._tasks.add(task)
        task.add_done_callback(self._tasks.discard)
        return True

    async def _run(self, name: str, job: Callable[[], Awaitable[None]]) -> None:
        try:
            async with asyncio.timeout(self._timeout_s):
                await job()
        except asyncio.CancelledError:
            raise
        except Exception:
            # After the response: nobody to tell but the log (X1).
            log.exception("background_job_failed", job=name)

    async def wait(self) -> None:
        """Wait for the jobs running now (tests and graceful shutdown)."""
        if self._tasks:
            await asyncio.gather(*list(self._tasks), return_exceptions=True)

    async def close(self) -> None:
        """Cancel what is still running and wait for it to stop."""
        for task in list(self._tasks):
            task.cancel()
        await self.wait()
