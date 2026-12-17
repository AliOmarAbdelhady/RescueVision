"""Current user's inbox. Only read_at is mutable by the recipient."""

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from rescuevision_api.core.pagination import Position
from rescuevision_api.incidents import inbox_models as m


async def listed(
    session: AsyncSession, query: m.InboxQuery, after: Position | None
) -> list[m.Notification]:
    rows = await session.execute(
        text("""
        SELECT id,incident_id,kind,title,body,severity,created_at,read_at,
               alert_id,mission_id,case_id,sos_id,route_id
        FROM notifications
        WHERE user_id=app.current_user_id()
          AND (NOT :unread OR read_at IS NULL)
          AND (CAST(:incident AS uuid) IS NULL OR incident_id=:incident)
          AND (CAST(:kind AS notification_kind) IS NULL OR kind=:kind)
          AND (CAST(:after AS uuid) IS NULL OR (created_at,id)<(:stamp,:after))
        ORDER BY created_at DESC,id DESC LIMIT :size
    """),
        {
            "unread": query.unread_only,
            "incident": query.incident_id,
            "kind": query.kind,
            "after": after.last_id if after else None,
            "stamp": after.sort_value if after else None,
            "size": query.limit + 1,
        },
    )
    return [m.Notification.model_validate(row) for row in rows.mappings()]


async def mark(session: AsyncSession, body: m.MarkRead) -> int:
    count: int = (
        await session.execute(
            text("""
        WITH changed AS (
            UPDATE notifications SET read_at=now()
            WHERE user_id=app.current_user_id() AND read_at IS NULL
              AND (CAST(:incident AS uuid) IS NULL OR incident_id=:incident)
              AND (id=ANY(CAST(:ids AS uuid[])) OR created_at<:until)
            RETURNING 1)
        SELECT count(*) FROM changed
    """),
            {"ids": body.notification_ids, "until": body.all_before, "incident": body.incident_id},
        )
    ).scalar_one()
    return count
