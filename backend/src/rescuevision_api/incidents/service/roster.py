"""Assign own staff to an incident, and answer offers in the account inbox (B4, D5).

The database commands hold the rules and the locks; they also write the audit
row, the account notice and the event for the roster managers.
"""

from dataclasses import dataclass
from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from rescuevision_api.core import access
from rescuevision_api.core.errors import ForbiddenError
from rescuevision_api.core.idempotency import Answer, claim, run_once
from rescuevision_api.core.pagination import Page, PageQuery, Position, page_of, position
from rescuevision_api.core.refusals import refusals
from rescuevision_api.events.schemas import ParticipationChanged
from rescuevision_api.incidents import roster_models as m
from rescuevision_api.incidents.repository import roster as repo
from rescuevision_api.incidents.service import Operations


@dataclass(frozen=True, slots=True)
class Roster:
    ops: Operations
    incident: UUID

    async def _manager(self, session: AsyncSession) -> None:
        # The route requires incident.assign; the agency must also take part.
        # A closed or historical incident keeps its roster (02, rule 6).
        scope = await access.incident_member(session, self.ops.actor, self.incident)
        if scope.participation is None:
            raise ForbiddenError(access.INCIDENT_READ_ONLY)

    async def listing(self, query: m.RosterQuery) -> Page[m.RosterEntry]:
        actor = self.ops.actor.user_id
        scope = query.scope("roster", actor=actor, path={"incident": self.incident})
        async with self.ops.services.db.as_user(actor) as session:
            await self._manager(session)
            rows = await repo.listed(
                session, self.incident, query, position(query, scope, self.ops.codec)
            )
        return page_of(
            rows,
            query=query,
            scope=scope,
            codec=self.ops.codec,
            position_of=lambda r: Position(r.id, r.id),
        )

    async def candidates(self, query: m.CandidateQuery) -> Page[m.AssignmentCandidate]:
        actor = self.ops.actor.user_id
        scope = query.scope("roster.candidates", actor=actor, path={"incident": self.incident})
        async with self.ops.services.db.as_user(actor) as session:
            await self._manager(session)
            rows = await repo.candidates(
                session, self.incident, query, position(query, scope, self.ops.codec)
            )
        return page_of(
            rows,
            query=query,
            scope=scope,
            codec=self.ops.codec,
            position_of=lambda r: Position(r.full_name, r.user_id),
        )

    async def assign(self, body: m.GrantAccess, key: str) -> Answer:
        request = claim("roster.assign", key, path={"incident": self.incident}, body=body)
        async with self.ops.services.db.as_user(self.ops.actor.user_id) as session:
            await self._manager(session)

            async def effect() -> tuple[int, m.AccessReceipt]:
                return 201, await repo.receipt(
                    session, await repo.assign(session, self.incident, body)
                )

            with refusals():
                return await run_once(session, request, effect)

    async def revoke(self, assignment: UUID, body: m.RevokeAccess, key: str) -> Answer:
        request = claim(
            "roster.revoke",
            key,
            path={"incident": self.incident, "assignment": assignment},
            body=body,
        )
        async with self.ops.services.db.as_user(self.ops.actor.user_id) as session:
            await self._manager(session)

            async def effect() -> tuple[int, m.RevokeReceipt]:
                await repo.revoke(session, self.incident, assignment, body)
                return 200, await repo.closed(session, assignment)

            with refusals():
                return await run_once(session, request, effect)


async def invitations(ops: Operations, query: PageQuery) -> Page[m.AccountInvitation]:
    scope = query.scope("invitations", actor=ops.actor.user_id)
    async with ops.services.db.as_user(ops.actor.user_id) as session:
        rows = await repo.invitations(session, position(query, scope, ops.codec), query.limit)
    return page_of(
        rows,
        query=query,
        scope=scope,
        codec=ops.codec,
        position_of=lambda r: Position(r.invited_at, r.id),
    )


async def answer(ops: Operations, invitation: UUID, body: m.InvitationAnswer, key: str) -> Answer:
    request = claim("invitations.answer", key, path={"invitation": invitation}, body=body)
    async with ops.services.db.as_user(ops.actor.user_id) as session:

        async def effect() -> tuple[int, m.InvitationReceipt]:
            # Analysts and responders get personal offers; commanders answer for
            # their agency. The two never overlap.
            if ops.actor.role_code == "COMMANDER":
                incident, joined = await repo.answer_agency(
                    session,
                    invitation=invitation,
                    incident=None,
                    version=body.version,
                    accept=body.accept,
                )
                if body.accept:
                    await ops.publish(
                        session,
                        incident,
                        ParticipationChanged(agency_id=joined.agency_id, status="ACTIVE"),
                    )
                kind = "AGENCY"
            else:
                incident = await repo.answer_staff(session, invitation, body)
                kind = "STAFF"
            return 200, m.InvitationReceipt.model_validate(
                {
                    "id": invitation,
                    "kind": kind,
                    "accepted": body.accept,
                    "incident_id": incident if body.accept else None,
                }
            )

        with refusals():
            return await run_once(session, request, effect)
