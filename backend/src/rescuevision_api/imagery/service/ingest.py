"""Bulk imagery ingest service boundary (docs/ingest-plan/06-api-and-events.md).

Contract 3 lands ahead of the ingest worker and storage pipeline (steps 10 to 18).
Every operation enforces incident authorization and refuses with ``ingest_not_ready``
until the backing service is wired in.
"""

from dataclasses import dataclass
from typing import NoReturn
from uuid import UUID

from rescuevision_api.core import access
from rescuevision_api.core.auth import Principal
from rescuevision_api.core.errors import UnavailableError
from rescuevision_api.core.uow import Database


@dataclass(frozen=True, slots=True)
class Batches:
    db: Database
    actor: Principal
    incident: UUID

    async def refuse_read(self) -> NoReturn:
        async with self.db.as_user(self.actor.user_id) as session:
            await access.incident_member(session, self.actor, self.incident)
        raise UnavailableError("ingest_not_ready")

    async def refuse_write(self) -> NoReturn:
        async with self.db.as_user(self.actor.user_id) as session:
            await access.participating_agency(session, self.actor, self.incident)
        raise UnavailableError("ingest_not_ready")
