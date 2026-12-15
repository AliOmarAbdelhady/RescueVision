"""Outgoing e-mail behind one small interface (step 2.2; the real sender is step 4.2).

A message is a template name, a recipient and the template's parameters. A
link that carries a token keeps the token in the URL fragment (``#token=``),
which browsers never send to a server, so it cannot reach an access log.
``LogOnlyEmailSender`` records only that a message would be sent: never the
recipient or the parameters, because they hold single-use tokens (NFR-SC-01).
"""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass, field
from typing import Literal, Protocol

from rescuevision_api.core.logging import get_logger

Template = Literal["password_reset", "invitation"]

log = get_logger(__name__)


@dataclass(frozen=True, slots=True)
class EmailMessage:
    to: str
    template: Template
    params: Mapping[str, str] = field(default_factory=dict)

    def __repr__(self) -> str:
        return f"EmailMessage(template={self.template!r}, to=<hidden>, params=<hidden>)"


class EmailSender(Protocol):
    async def send(self, message: EmailMessage) -> None: ...


class LogOnlyEmailSender:
    """Development and the demo until step 4.2 wires a real sender."""

    async def send(self, message: EmailMessage) -> None:
        log.info("email_not_sent", template=message.template)
