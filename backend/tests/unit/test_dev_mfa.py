"""The local MFA option requires explicit development settings and a fresh challenge."""

from dataclasses import replace
from unittest.mock import AsyncMock, MagicMock
from uuid import uuid4

import pyotp
import pytest
from asgi_lifespan import LifespanManager
from pydantic import ValidationError
from rescuevision_api import main
from rescuevision_api.core import tokens
from rescuevision_api.core.auth import AuthServices, Principal
from rescuevision_api.identity import repository as repo
from rescuevision_api.identity.repository import mfa as db
from rescuevision_api.identity.service import mfa

from tests.fixtures.app import build_app, make_settings


@pytest.mark.parametrize(
    ("environment", "tls_mode", "code"),
    [
        ("production", "local", "111111"),
        ("test", "local", "111111"),
        ("development", "public", "111111"),
        ("development", "local", ""),
        ("development", "local", "11111"),
        ("development", "local", "1111111"),
        ("development", "local", "１２３４５６"),
    ],
)
def test_refuse_unsafe_settings(environment: str, tls_mode: str, code: str) -> None:
    with pytest.raises(ValidationError, match="dev_fixed_mfa_code") as error:
        make_settings(environment=environment, tls_mode=tls_mode, dev_fixed_mfa_code=code)
    if code:
        assert code not in str(error.value)


async def test_local_enrollment_and_fresh_challenges(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("RV_DEV_FIXED_MFA_CODE", "111111")
    settings = make_settings(environment="development", tls_mode="local")
    log = MagicMock()
    monkeypatch.setattr(main, "log", log)
    app = build_app(settings, {})
    async with LifespanManager(app):
        log.warning.assert_called_once_with("development_fixed_mfa_code_enabled_local_use_only")
        services: AuthServices = replace(app.state.auth, db=MagicMock())
        assert "111111" not in repr(settings)
        assert "111111" not in repr(services)
        actor = MagicMock(
            spec=Principal, user_id=uuid4(), session_id=uuid4(), email="demo@example.test"
        )
        setup = AsyncMock()
        enable = AsyncMock(return_value=True)
        monkeypatch.setattr(db, "setup", setup)
        monkeypatch.setattr(db, "enable", enable)
        monkeypatch.setattr(repo, "write_security_audit", AsyncMock())
        await mfa.enroll(services, actor)
        seed = setup.call_args.args[2]
        setup.return_value = seed
        assert len(await mfa.confirm(services, actor, "111111")) == 10
        enable.assert_awaited_once()

        data = (actor.user_id, seed)
        consume = AsyncMock(side_effect=[data, None, data])
        advance = AsyncMock(return_value=False)
        monkeypatch.setattr(db, "consume", consume)
        monkeypatch.setattr(db, "advance", advance)
        session = AsyncMock()
        proof = mfa.Proof("W" + tokens.compose(uuid4(), tokens.new_secret()), "111111", "TOTP")
        assert await mfa.verify(session, services, proof) == actor.user_id
        assert await mfa.verify(session, services, proof) is None
        fresh = replace(proof, challenge_token="M" + tokens.compose(uuid4(), tokens.new_secret()))
        assert await mfa.verify(session, services, fresh) == actor.user_id
        advance.assert_not_awaited()


@pytest.mark.parametrize(("fixed", "submitted"), [(None, "111111"), ("111111", "222222")])
async def test_invalid_code_counts_as_failure(
    monkeypatch: pytest.MonkeyPatch, fixed: str | None, submitted: str
) -> None:
    settings = make_settings(environment="development", dev_fixed_mfa_code=fixed)
    async with LifespanManager(app := build_app(settings, {})):
        services: AuthServices = app.state.auth
        user = uuid4()
        nonce = bytes(12)
        seed = nonce + mfa._cipher(services).encrypt(
            nonce, pyotp.random_base32().encode(), user.bytes
        )
        monkeypatch.setattr(pyotp.TOTP, "generate_otp", lambda self, step: "333333")
        monkeypatch.setattr(db, "consume", AsyncMock(return_value=(user, seed)))
        advance = AsyncMock(return_value=False)
        failure = AsyncMock(return_value=MagicMock(just_locked=False))
        monkeypatch.setattr(db, "advance", advance)
        monkeypatch.setattr(repo, "record_login_result", failure)
        monkeypatch.setattr(repo, "write_security_audit", AsyncMock())
        session = AsyncMock()
        proof = mfa.Proof("W" + tokens.compose(uuid4(), tokens.new_secret()), submitted, "TOTP")
        assert await mfa.verify(session, services, proof) is None
        assert advance.call_args.args[3:] == (None, None)
        failure.assert_awaited_once_with(session, user, ok=False)

        advance.return_value = True
        real = replace(
            proof, challenge_token="W" + tokens.compose(uuid4(), tokens.new_secret()), code="333333"
        )
        assert await mfa.verify(session, services, real) == user
        assert isinstance(advance.call_args.args[3], int)
        assert advance.call_args.args[4] is None
