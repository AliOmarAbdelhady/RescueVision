"""Which notification titles and bodies are message keys the clients translate.

Committed as ``contracts/notifications.json`` so the web and mobile clients can
check that each key has an English and an Arabic text, the way
``contracts/problems.json`` works for problem codes:

    uv run rescuevision-notifications ../contracts/notifications.json           # write
    uv run rescuevision-notifications --check ../contracts/notifications.json   # drift gate

A kind with keys always stores ``notifications.<kind>.title`` and ``.body``.
A kind without keys stores text a person wrote (a hazard rule's name and
warning), which the clients show as it is. A unit test scans the source for
every key and every kind the delivery job writes.
"""

from __future__ import annotations

import argparse
import json
import sys
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from pathlib import Path
from types import MappingProxyType
from typing import Final, get_args

from rescuevision_api.incidents.inbox_models import Kind


@dataclass(frozen=True, slots=True)
class NotificationKind:
    keyed: bool
    meaning: str


_ENTRIES: dict[str, NotificationKind] = {
    "ASSIGNMENT": NotificationKind(
        True,
        "A mission was assigned to the recipient or their team, or, for commanders, "
        "an assignee declined it.",
    ),
    "CASE_UPDATE": NotificationKind(False, "Reserved; the server writes none yet."),
    "HAZARD_ALERT": NotificationKind(
        False, "A hazard rule fired: the title is the rule's name and the body its warning."
    ),
    "INVITATION": NotificationKind(
        True,
        "The recipient or their agency was offered or given access to an incident. It never "
        "names the incident; GET /me/invitations and the incident list show what changed.",
    ),
    "ROUTE_CHANGED": NotificationKind(
        True,
        "A new route was created for the mission or a road closure invalidated an active route. "
        "Check the current mission and route status before travel.",
    ),
    "SOS": NotificationKind(True, "A responder raised an SOS the recipient should answer."),
}

KINDS: Final[Mapping[str, NotificationKind]] = MappingProxyType(_ENTRIES)
ALL_KINDS: Final[frozenset[str]] = frozenset(get_args(Kind))


def keys(kind: str) -> tuple[str, str]:
    """The title and body keys of a keyed kind."""
    stem = f"notifications.{kind.lower()}"
    return f"{stem}.title", f"{stem}.body"


def document() -> dict[str, dict[str, object]]:
    out: dict[str, dict[str, object]] = {}
    for kind, entry in sorted(KINDS.items()):
        title, body = keys(kind) if entry.keyed else (None, None)
        out[kind] = {"title_key": title, "body_key": body, "meaning": entry.meaning}
    return out


def render() -> str:
    return json.dumps(document(), indent=2, sort_keys=True, ensure_ascii=False) + "\n"


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="rescuevision-notifications",
        description="Write the notification key catalogue, or check the committed one.",
    )
    parser.add_argument("path", type=Path, help="normally ../contracts/notifications.json")
    parser.add_argument("--check", action="store_true", help="exit 1 if the file differs")
    args = parser.parse_args(argv)
    path: Path = args.path
    expected = render()
    if not args.check:
        path.write_text(expected, encoding="utf-8")
        return 0
    if not path.exists():
        sys.stderr.write(f"{path} is missing; write it with rescuevision-notifications {path}\n")
        return 1
    if path.read_text(encoding="utf-8") != expected:
        sys.stderr.write(f"{path} differs from the code; regenerate it\n")
        return 1
    return 0
