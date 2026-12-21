"""Incident raster catalog, hash-pinned registration and non-personal map export."""

import re
from dataclasses import dataclass
from uuid import UUID

from botocore.exceptions import BotoCoreError, ClientError

from rescuevision_api.core import access
from rescuevision_api.core.errors import ConflictError, PayloadTooLargeError, UnavailableError
from rescuevision_api.core.idempotency import claim, run_once
from rescuevision_api.core.pagination import Page, Position, page_of, position
from rescuevision_api.imagery import schemas as m
from rescuevision_api.imagery.repository import board
from rescuevision_api.imagery.repository import maps as repo
from rescuevision_api.imagery.service import Analysis
from rescuevision_api.jobs import service as jobs


@dataclass(frozen=True, slots=True)
class Maps:
    analysis: Analysis

    async def products(self, q: m.Products) -> Page[m.Raster]:
        inventory = self.analysis.inventory
        incident = self.analysis.incident
        scope = q.scope(
            "imagery.rasters", actor=inventory.actor.user_id, path={"incident": incident}
        )
        async with inventory.services.db.as_user(inventory.actor.user_id) as session:
            await access.incident_member(session, inventory.actor, incident)
            rows = await repo.products(session, incident, q, position(q, scope, inventory.codec))
        rasters = []
        for row, key in rows:
            if re.fullmatch(rf"incidents/{incident}/media/[a-f0-9-]{{36}}", key):
                try:
                    row.download_url = inventory.storage.download(key, 60)
                except (ClientError, BotoCoreError, OSError) as exc:
                    raise UnavailableError from exc
            rasters.append(row)
        return page_of(
            rasters,
            query=q,
            scope=scope,
            codec=inventory.codec,
            position_of=lambda row: Position(row.created_at, row.id),
        )

    async def register(self, capture: UUID, body: m.ProductIn, key: str) -> m.AnalysisAccepted:
        inventory = self.analysis.inventory
        incident = self.analysis.incident
        request = claim(
            "imagery.register", key, path={"incident": incident, "capture": capture}, body=body
        )
        async with inventory.services.db.as_user(inventory.actor.user_id) as session:
            scope = await access.participating_agency(session, inventory.actor, incident)
            if scope.status == "CLOSED":
                raise ConflictError("incident_closed")

            async def effect() -> tuple[int, m.JobReceipt]:
                media = await repo.accepted(session, incident, capture, body)
                if not media:
                    raise ConflictError("raster_source_invalid")
                identifier = await jobs.submit(
                    session,
                    jobs.Submission(
                        incident,
                        self.analysis.correlation,
                        "REGISTER_RASTER",
                        {**body.model_dump(mode="json"), "media_id": str(media)},
                        capture,
                    ),
                )
                return 202, m.JobReceipt(job_id=identifier)

            result = await run_once(session, request, effect)
            receipt = m.JobReceipt.model_validate(result.body)
            return m.AnalysisAccepted(
                job_id=receipt.job_id,
                status_url=f"/api/v1/incidents/{incident}/jobs/{receipt.job_id}",
            )

    async def layers(self) -> m.MapInfo:
        inventory = self.analysis.inventory
        incident = self.analysis.incident
        async with inventory.services.db.as_user(inventory.actor.user_id) as session:
            await access.incident_member(session, inventory.actor, incident)
            return await repo.layers(session, incident)

    async def export(self, q: m.Export) -> str:
        inventory = self.analysis.inventory
        incident = self.analysis.incident
        async with inventory.services.db.as_user(inventory.actor.user_id) as session:
            await access.incident_member(session, inventory.actor, incident)
            result = await repo.export(session, incident, q)
            if result is None or len(result.encode()) > 5 * 1024 * 1024:
                raise PayloadTooLargeError("export_too_large")
            return result

    async def board(self) -> str:
        inventory = self.analysis.inventory
        incident = self.analysis.incident
        async with inventory.services.db.as_user(inventory.actor.user_id) as session:
            await access.incident_member(session, inventory.actor, incident, operations=True)
            result = await board.board(session, incident)
            if result is None or len(result.encode()) > 5 * 1024 * 1024:
                raise PayloadTooLargeError("export_too_large")
            return result
