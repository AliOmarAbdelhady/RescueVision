"""Exercise the OD-42 command with the owner of an isolated PostGIS database."""

import asyncio
import sys

import httpx
import pytest
from rescuevision_api.identity.cli import main
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.fixtures.database import IsolatedDatabase
from tests.fixtures.factories import Factory
from tests.fixtures.staff import STAFF_CREDENTIAL, staff_password_hash

EMAIL = "bootstrap@example.test"


@pytest.fixture
def command(database: IsolatedDatabase, monkeypatch: pytest.MonkeyPatch) -> str:
    settings = database.settings()
    monkeypatch.setenv("RV_ADMIN_DATABASE_URL", database.owner_url)
    monkeypatch.setenv("RV_CONSOLE_ORIGIN", settings.console_origin)
    monkeypatch.setenv("RV_SESSION_TOKEN_PEPPER", settings.session_token_pepper.get_secret_value())
    monkeypatch.setattr(
        sys,
        "argv",
        [
            "rescuevision-admin",
            "invite-platform-admin",
            "--email",
            EMAIL,
            "--name",
            "Console Admin",
        ],
    )
    return settings.console_origin + "/accept-invitation#token="


@pytest.fixture(params=[False, True])
async def target(request: pytest.FixtureRequest, factory: Factory, command: str) -> str:
    if request.param:
        placeholder = "demo-not-a-real-hash"
        await factory.user(
            agency_id=None, role="PLATFORM_ADMIN", email=EMAIL.upper(), password_hash=placeholder
        )
    return command


async def test_bootstrap_issues_one_link_and_replaces_only_unused_invitations(
    target: str,
    owner: AsyncEngine,
    db_client: httpx.AsyncClient,
    capsys: pytest.CaptureFixture[str],
) -> None:
    links = []
    for _ in range(2):
        await asyncio.to_thread(main)
        output = capsys.readouterr()
        assert output.err == ""
        assert output.out.startswith(target)
        assert output.out.count("\n") == 1
        links.append(output.out.strip().removeprefix(target))
    async with owner.connect() as conn:
        row = (
            await conn.execute(
                text("""
            SELECT u.role_code, u.status, u.password_hash, t.expires_at - t.created_at,
                   (SELECT count(*) FROM audit_log WHERE entity_id = u.id::text
                    AND action = 'INVITATION_SENT')
            FROM users u JOIN platform.user_action_tokens t ON u.id = t.user_id
            WHERE u.email = :email AND t.purpose = 'INVITE'
        """),
                {"email": EMAIL},
            )
        ).one()
        assert tuple(row[:3]) == ("PLATFORM_ADMIN", "INVITED", "!invited")
        assert row[3].total_seconds() == 72 * 3600
        assert row[4] == 2
    for token, status in zip(links, (401, 204), strict=True):
        response = await db_client.post(
            "/api/v1/auth/invitations/accept", json={"token": token, "password": STAFF_CREDENTIAL}
        )
        assert response.status_code == status


@pytest.mark.parametrize("admin", [True, False])
async def test_bootstrap_refuses_existing_password_or_agency_user(
    command: str,
    factory: Factory,
    owner: AsyncEngine,
    capsys: pytest.CaptureFixture[str],
    *,
    admin: bool,
) -> None:
    user = await factory.user(
        agency_id=None if admin else await factory.agency(),
        role="PLATFORM_ADMIN" if admin else "AGENCY_ADMIN",
        email=EMAIL,
        password_hash=await staff_password_hash() if admin else None,
    )
    with pytest.raises(SystemExit) as exc:
        await asyncio.to_thread(main)
    assert exc.value.code == 2
    captured = capsys.readouterr()
    assert not captured.out
    assert "use password reset" in captured.err
    assert command not in captured.err
    async with owner.connect() as conn:
        assert (
            await conn.scalar(text("SELECT status FROM users WHERE id = :id"), {"id": user})
            == "ACTIVE"
        )
        assert (
            await conn.scalar(
                text("SELECT count(*) FROM platform.user_action_tokens WHERE user_id = :id"),
                {"id": user},
            )
            == 0
        )
