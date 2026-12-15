"""Identity service rules that need a state the HTTP tests cannot reach in one
request: the user is suspended after their session was resolved (step 2.2
review, L_test.md F4). The answer is 401, never a 500 or a fake success."""

from __future__ import annotations

from uuid import UUID

import pytest
from pydantic import SecretStr
from rescuevision_api.core.auth import AuthServices, Principal
from rescuevision_api.core.db import Engines
from rescuevision_api.core.errors import UnauthenticatedError
from rescuevision_api.core.passwords import PasswordHasher
from rescuevision_api.core.tokens import TokenHasher
from rescuevision_api.core.uow import Database
from rescuevision_api.identity import service
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.fixtures.app import CONSOLE_ORIGIN
from tests.fixtures.email import FakeEmailSender, RecordingSleep
from tests.fixtures.factories import Factory
from tests.fixtures.staff import STAFF_CREDENTIAL, staff_password_hash

NEW_CREDENTIAL = "a different long passphrase"


@pytest.fixture
def services(engines: Engines) -> AuthServices:
    return AuthServices(
        db=Database(engines),
        tokens=TokenHasher(SecretStr("p" * 16 + "q" * 16)),
        passwords=PasswordHasher(),
        email=FakeEmailSender(),
        console_origin=CONSOLE_ORIGIN,
        sleep=RecordingSleep(),
    )


async def _suspended_principal(factory: Factory, owner: AsyncEngine) -> Principal:
    """A principal resolved a moment ago for a user who is suspended now."""
    agency = await factory.agency()
    user = await factory.user(agency_id=agency, password_hash=await staff_password_hash())
    email = await factory.email_of(user)
    async with owner.begin() as conn:
        await conn.execute(text("UPDATE users SET status = 'SUSPENDED' WHERE id = :u"), {"u": user})
    return Principal(
        user_id=user,
        session_id=UUID(int=1),
        client_kind="MOBILE",
        agency_id=agency,
        agency_name="Test",
        role_code="FIELD_RESPONDER",
        full_name="Real Name",
        email=email,
        phone=None,
        permissions=frozenset(),
    )


@pytest.mark.parametrize(
    "change",
    [
        service.ProfileChange(full_name="Ghost Edit"),
        service.ProfileChange(set_phone=True, phone="+20 1"),
        service.ProfileChange(current_password=STAFF_CREDENTIAL, new_password=NEW_CREDENTIAL),
    ],
)
async def test_a_profile_change_after_suspension_is_401_and_changes_nothing(
    services: AuthServices, factory: Factory, owner: AsyncEngine, change: service.ProfileChange
) -> None:
    principal = await _suspended_principal(factory, owner)
    with pytest.raises(UnauthenticatedError):
        await service.update_me(services, principal, change)
    async with owner.connect() as conn:
        row = (
            await conn.execute(
                text("SELECT full_name, phone, password_hash FROM users WHERE id = :u"),
                {"u": principal.user_id},
            )
        ).one()
    assert row.full_name != "Ghost Edit"
    assert row.phone is None
    assert row.password_hash == await staff_password_hash()


async def test_signing_out_everywhere_after_suspension_is_401(
    services: AuthServices, factory: Factory, owner: AsyncEngine
) -> None:
    principal = await _suspended_principal(factory, owner)
    with pytest.raises(UnauthenticatedError):
        await service.logout(services, principal, all_sessions=True)
