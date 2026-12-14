"""Test doubles for sign-in: an e-mail sender that keeps messages, and a sleeper
that records the progressive delay instead of waiting it."""

from __future__ import annotations

from collections.abc import Awaitable, Callable

from rescuevision_api.core.email import EmailMessage


class FakeEmailSender:
    def __init__(self) -> None:
        self.sent: list[EmailMessage] = []

    async def send(self, message: EmailMessage) -> None:
        self.sent.append(message)


class RecordingSleep:
    """Records each sign-in delay instead of waiting; ``during`` runs inside
    the wait, so a test can look at what is already true at that moment."""

    def __init__(self) -> None:
        self.calls: list[float] = []
        self.during: Callable[[], Awaitable[None]] | None = None

    async def __call__(self, seconds: float) -> None:
        self.calls.append(seconds)
        if self.during is not None:
            await self.during()
