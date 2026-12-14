"""Personal notification read model."""

from rescuevision_api.core.pagination import Page, Position, page_of, position
from rescuevision_api.incidents import inbox_models as m
from rescuevision_api.incidents.repository import inbox
from rescuevision_api.incidents.service import Operations


async def listing(ops: Operations, query: m.InboxQuery) -> Page[m.Notification]:
    scope = query.scope("notifications", actor=ops.actor.user_id, path={})
    async with ops.services.db.as_user(ops.actor.user_id) as session:
        rows = await inbox.listed(session, query, position(query, scope, ops.codec))
    return page_of(
        rows,
        query=query,
        scope=scope,
        codec=ops.codec,
        position_of=lambda r: Position(r.created_at, r.id),
    )


async def mark(ops: Operations, body: m.MarkRead) -> m.Marked:
    async with ops.services.db.as_user(ops.actor.user_id) as session:
        return m.Marked(updated=await inbox.mark(session, body))
