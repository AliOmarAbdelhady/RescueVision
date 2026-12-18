"""The notification key catalogue matches what the server writes (C1, W3).

The scan finds every ``notifications.<kind>.title`` or ``.body`` literal in the
package and the migrations, and every kind the push delivery job turns into a
key with ``'notifications.'||lower(kind)``. Each must be a keyed kind in the
catalogue, and each keyed kind must be written somewhere, so a key is neither
missing for the clients nor left behind after the server stops sending it.
"""

from __future__ import annotations

import json
import re
from pathlib import Path

import pytest
from rescuevision_api.incidents import notification_keys
from rescuevision_api.jobs import delivery

SOURCE = Path(notification_keys.__file__).resolve().parents[1]
REPO = SOURCE.parents[2]
CONTRACT = REPO / "contracts" / "notifications.json"
MIGRATIONS = REPO / "database" / "migrations"
LITERAL = re.compile(r"notifications\.([a-z_]+)\.(title|body)")
DYNAMIC = "'notifications.'||lower(t.kind)||'.title'"


def _literal_kinds() -> set[str]:
    found: set[str] = set()
    for path in [*SOURCE.rglob("*.py"), *MIGRATIONS.glob("*.sql")]:
        if path.name == "notification_keys.py":
            continue
        for kind, _part in LITERAL.findall(path.read_text(encoding="utf-8")):
            found.add(kind.upper())
    return found


def _delivered_kinds() -> set[str]:
    text = Path(delivery.__file__).read_text(encoding="utf-8")
    assert DYNAMIC in text, "the delivery job no longer builds keys from the kind"
    targets = text[text.index("targets AS (") : text.index("created AS (")]
    return set(re.findall(r"'([A-Z_]+)'", targets)) & notification_keys.ALL_KINDS


def test_every_kind_is_catalogued() -> None:
    assert set(notification_keys.KINDS) == notification_keys.ALL_KINDS


def test_written_keys_are_exactly_the_keyed_kinds() -> None:
    delivered = _delivered_kinds()
    assert delivered == {"SOS", "INVITATION", "ASSIGNMENT"}
    written = _literal_kinds() | delivered
    keyed = {kind for kind, entry in notification_keys.KINDS.items() if entry.keyed}
    assert written == keyed


def test_keys_follow_the_kind() -> None:
    assert notification_keys.keys("ROUTE_CHANGED") == (
        "notifications.route_changed.title",
        "notifications.route_changed.body",
    )
    document = notification_keys.document()
    assert document["HAZARD_ALERT"]["title_key"] is None
    assert document["SOS"]["body_key"] == "notifications.sos.body"


def test_route_changed_covers_both_notification_sources() -> None:
    routing_writer = (SOURCE / "routing" / "repository.py").read_text(encoding="utf-8")
    assert "'ROUTE_CHANGED'::notification_kind" in routing_writer
    migrations = "\n".join(path.read_text(encoding="utf-8") for path in MIGRATIONS.glob("*.sql"))
    assert "'ROUTE_CHANGED'::notification_kind" in migrations
    meaning = notification_keys.KINDS["ROUTE_CHANGED"].meaning
    assert "new route" in meaning
    assert "road closure" in meaning


def test_committed_contract_matches(capsys: pytest.CaptureFixture[str]) -> None:
    assert notification_keys.main(["--check", str(CONTRACT)]) == 0, capsys.readouterr().err
    assert json.loads(CONTRACT.read_text(encoding="utf-8")) == notification_keys.document()


def test_check_fails_on_a_missing_or_stale_file(tmp_path: Path) -> None:
    target = tmp_path / "notifications.json"
    assert notification_keys.main(["--check", str(target)]) == 1
    assert notification_keys.main([str(target)]) == 0
    assert notification_keys.main(["--check", str(target)]) == 0
    target.write_text("{}\n", encoding="utf-8")
    assert notification_keys.main(["--check", str(target)]) == 1
