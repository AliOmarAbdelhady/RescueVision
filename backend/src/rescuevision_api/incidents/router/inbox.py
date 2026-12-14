"""The signed-in user's inbox."""

from typing import Annotated

from fastapi import APIRouter, Query

from rescuevision_api.core.pagination import Page
from rescuevision_api.core.ratelimit import LimitedRoute, limited
from rescuevision_api.incidents import inbox_models as m
from rescuevision_api.incidents.router import Ops
from rescuevision_api.incidents.service import inbox

router = APIRouter(tags=["notifications"], route_class=LimitedRoute)


@router.get("/me/notifications", dependencies=limited("read"))
async def list_notifications(
    query: Annotated[m.InboxQuery, Query()], ops: Ops
) -> Page[m.Notification]:
    return await inbox.listing(ops, query)


@router.post("/me/notifications/read", dependencies=limited("write"))
async def mark_notifications_read(body: m.MarkRead, ops: Ops) -> m.Marked:
    return await inbox.mark(ops, body)
