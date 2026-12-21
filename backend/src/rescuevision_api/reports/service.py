"""Report visibility, snapshot creation and durable export requests."""

import re
from dataclasses import dataclass
from uuid import UUID

from botocore.exceptions import BotoCoreError, ClientError
from sqlalchemy.ext.asyncio import AsyncSession

from rescuevision_api.core import access
from rescuevision_api.core.auth import Principal
from rescuevision_api.core.errors import (
    ConflictError,
    ForbiddenError,
    NotFoundError,
    UnavailableError,
)
from rescuevision_api.core.idempotency import claim, run_once
from rescuevision_api.core.pagination import CursorCodec, Page, Position, page_of, position
from rescuevision_api.core.storage import Quarantine
from rescuevision_api.core.uow import Database
from rescuevision_api.events.schemas import NewEvent, ReportUpdated, ToAgency, ToEveryone
from rescuevision_api.events.service import append
from rescuevision_api.jobs import service as jobs
from rescuevision_api.reports import repository as repo
from rescuevision_api.reports import schemas as m


@dataclass(frozen=True, slots=True)
class Reports:
    db: Database
    actor: Principal
    correlation: UUID
    codec: CursorCodec
    storage: Quarantine
    embeddings: bool

    async def similar(self, incident: UUID, body: m.Similar) -> list[m.Match]:
        async with self.db.as_user(self.actor.user_id) as session:
            await access.incident_member(session, self.actor, incident)
            if not self.embeddings:
                raise ConflictError("task_disabled")
            return await repo.similar(session, incident, body)

    async def _visible(self, session: AsyncSession, incident: UUID) -> None:
        try:
            await access.incident_member(session, self.actor, incident)
        except NotFoundError:
            if not await repo.shared(session, incident):
                raise

    async def listing(self, incident: UUID | None, q: m.Query) -> Page[m.ReportSummary]:
        scope = (
            q.scope("reports.shared", actor=self.actor.user_id)
            if incident is None
            else q.scope("reports.list", actor=self.actor.user_id, path={"incident": incident})
        )
        async with self.db.as_user(self.actor.user_id) as session:
            if incident is not None:
                await self._visible(session, incident)
            rows = await repo.listing(session, incident, q, position(q, scope, self.codec))
        return page_of(
            rows,
            query=q,
            scope=scope,
            codec=self.codec,
            position_of=lambda row: Position(row.created_at, row.id),
        )

    async def detail(self, incident: UUID, identifier: UUID) -> m.ReportDetail:
        async with self.db.as_user(self.actor.user_id) as session:
            await self._visible(session, incident)
            return (await repo.detail(session, incident, identifier))[0]

    async def _event(self, session: AsyncSession, report: m.ReportDetail) -> None:
        agency = self.actor.agency_id
        if agency is None:
            raise ForbiddenError("not_authoring_agency")
        await append(
            session,
            NewEvent(
                incident_id=report.incident_id,
                payload=ReportUpdated(report_id=report.id, status=report.status),
                audience=(ToEveryone(),)
                if report.status in ("APPROVED", "PUBLISHED")
                else (ToAgency(agency=agency),),
                correlation_id=self.correlation,
            ),
        )

    async def generate(self, incident: UUID, body: m.ReportCreate) -> m.ReportDetail:
        async with self.db.as_user(self.actor.user_id) as session:
            await access.participating_agency(session, self.actor, incident)
            identifier = await repo.create(session, incident, body)
            report, _ = await repo.detail(session, incident, identifier)
            await self._event(session, report)
            return report

    async def export(
        self, incident: UUID, identifier: UUID, body: m.Locale, key: str
    ) -> m.ReportAccepted:
        request = claim(
            "reports.pdf", key, path={"incident": incident, "report": identifier}, body=body
        )
        async with self.db.as_user(self.actor.user_id) as session:
            await access.participating_agency(session, self.actor, incident)
            await repo.detail(session, incident, identifier)

            async def effect() -> tuple[int, m.Receipt]:
                job = await jobs.submit(
                    session,
                    jobs.Submission(
                        incident,
                        self.correlation,
                        "REPORT",
                        {"report_id": str(identifier), "locale": body.locale},
                    ),
                )
                return 202, m.Receipt(job_id=job)

            result = await run_once(session, request, effect)
            receipt = m.Receipt.model_validate(result.body)
            return m.ReportAccepted(
                job_id=receipt.job_id,
                status_url=f"/api/v1/incidents/{incident}/jobs/{receipt.job_id}",
            )

    async def pdf(self, incident: UUID, identifier: UUID) -> m.ReportDownload:
        async with self.db.as_user(self.actor.user_id) as session:
            await self._visible(session, incident)
            _, key = await repo.detail(session, incident, identifier)
        if not key or not re.fullmatch(
            rf"incidents/{incident}/reports/{identifier}/[0-9a-f-]{{36}}\.pdf", key
        ):
            raise NotFoundError("report_pdf_missing")
        try:
            return m.ReportDownload(download_url=self.storage.download(key, 60))
        except (OSError, BotoCoreError, ClientError) as exc:
            raise UnavailableError from exc

    async def change(
        self,
        incident: UUID,
        identifier: UUID,
        action: m.Action,
        body: m.Payload = None,
        *,
        revision: str | None = None,
    ) -> m.ReportDetail:
        async with self.db.as_user(self.actor.user_id) as session:
            await access.participating_agency(session, self.actor, incident)
            # An author without report.approve writes the commentary and submits (OD-03).
            if (
                isinstance(body, m.ReportEdit)
                and body.title is not None
                and not self.actor.can("report.approve")
            ):
                raise ForbiddenError("report_title_restricted")
            agency = await repo.author(session, incident, identifier)
            if agency is None:
                raise ForbiddenError("not_authoring_agency")
            access.authoring_agency(self.actor, agency)
            current = await repo.locked(session, identifier)
            if current is None:  # Visible, but no longer a draft this person may change.
                raise ConflictError("report_transition_invalid")
            if revision is not None:
                locked_report, _ = await repo.detail(session, incident, identifier)
                if locked_report.revision != revision:
                    raise ConflictError
            before, after = TRANSITIONS[action]
            if current != before:
                raise ConflictError("report_transition_invalid")
            if isinstance(body, m.Share):
                await repo.share(session, identifier, body)
            else:
                await repo.update(session, identifier, after, body)
            report, _ = await repo.detail(session, incident, identifier)
            await self._event(session, report)
            return report


TRANSITIONS: dict[m.Action, tuple[m.Status, m.Status]] = {
    "edit": ("DRAFT", "DRAFT"),
    "submit": ("DRAFT", "PENDING_APPROVAL"),
    "return": ("PENDING_APPROVAL", "DRAFT"),
    "approve": ("PENDING_APPROVAL", "APPROVED"),
    "publish": ("APPROVED", "PUBLISHED"),
    "share": ("PUBLISHED", "PUBLISHED"),
}
