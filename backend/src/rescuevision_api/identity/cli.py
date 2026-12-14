"""Owner terminal only. Never pass the database URL or pepper on the command line."""

import argparse
import asyncio
import sys

from asyncpg import PostgresError
from pydantic import ValidationError
from sqlalchemy.exc import SQLAlchemyError

from rescuevision_api.core.inputs import Name, StrictInput
from rescuevision_api.identity.router import Email
from rescuevision_api.identity.service.bootstrap import (
    InvitationRefusedError,
    OwnerSettings,
    invite_admin,
)


class Invitation(StrictInput):
    email: Email
    name: Name


def main() -> None:
    parser = argparse.ArgumentParser(prog="rescuevision-admin", allow_abbrev=False)
    parser.add_argument("command", choices=["invite-platform-admin"])
    parser.add_argument("--email", required=True)
    parser.add_argument("--name", required=True)
    args = parser.parse_args()
    try:
        data = Invitation(email=args.email, name=args.name)
        link = asyncio.run(invite_admin(OwnerSettings(), data.email, data.name))
    except ValidationError:
        parser.error("Invalid address, name or owner settings.")
    except InvitationRefusedError:
        parser.error(
            "Requires a platform admin without a usable password. Otherwise use password reset."
        )
    except (SQLAlchemyError, PostgresError, OSError):
        parser.error("Could not issue invitation. Check the owner database connection.")
    sys.stdout.write(link + "\n")
