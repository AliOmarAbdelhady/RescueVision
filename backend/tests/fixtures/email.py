"""Test doubles for sign-in: an e-mail sender that keeps messages, and a sleeper
that records the progressive delay instead of waiting it."""

from __future__ import annotations

from rescuevision_api.core.email import EmailMessage


class FakeEmailSender:
    def __init__(self) -> None:
        self.sent: list[EmailMessage] = []

    async def send(self, message: EmailMessage) -> None:
        self.sent.append(message)


class RecordingSleep:
    def __init__(self) -> None:
        self.calls: list[float] = []

    async def __call__(self, seconds: float) -> None:
        self.calls.append(seconds)
