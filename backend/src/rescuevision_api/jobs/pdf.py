"""Render a frozen report. The queue carries identifiers and a locale only."""

from __future__ import annotations

import asyncio
from pathlib import Path
from typing import TYPE_CHECKING, Any
from uuid import UUID

from fpdf import FPDF
from fpdf.enums import XPos, YPos

if TYPE_CHECKING:
    from rescuevision_api.core.storage import Quarantine
    from rescuevision_api.jobs.worker import Connection, Job

FONTS = (
    Path("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),
    Path("/System/Library/Fonts/Supplemental/Arial Unicode.ttf"),
)
LABELS = {
    "buildings": ("Buildings", "المباني"),
    "confirmed": ("Human decisions", "القرارات البشرية"),
    "pending": ("Proposals awaiting review", "مقترحات تنتظر المراجعة"),
    "coverage_gaps": ("Unclassified buildings", "المباني غير المصنفة"),
    "cases": ("Assistance cases", "حالات المساعدة"),
}


MAP_TITLE = ("Building review coverage", "تغطية مراجعة المباني")
MAP_KEY = (
    "North up · Reviewed / total buildings per cell · Blank cells have no buildings",
    "الشمال إلى أعلى · المباني المراجعة / إجمالي المباني في كل خلية · الخلايا الفارغة بلا مبانٍ",
)
GRID_SIZE = 8


def _coverage(pdf: FPDF, grid: dict[str, Any]) -> None:
    """Plot only frozen, aggregated WGS84 cells. Origin is the southwest corner."""
    width = pdf.epw / GRID_SIZE
    left, top = pdf.l_margin, pdf.get_y()
    west, south, step = grid["west"], grid["south"], grid["step"]
    pdf.set_font("Report", size=9)
    pdf.cell(pdf.epw, 7, text=f"NW ({west:.2f}, {south + GRID_SIZE * step:.2f})")
    top += 7
    for index in range(GRID_SIZE + 1):
        offset = width * index
        pdf.line(left + offset, top, left + offset, top + pdf.epw)
        pdf.line(left, top + offset, left + pdf.epw, top + offset)
    for cell in grid["cells"]:
        x = left + width * cell["x"]
        y = top + width * (GRID_SIZE - 1 - cell["y"])
        label = f"{cell['reviewed']} / {cell['total']}"
        pdf.set_font("Report", size=9)
        pdf.set_font_size(9 * min(1, (width - 2) / pdf.get_string_width(label)))
        pdf.set_xy(x, y)
        pdf.cell(width, width, text=label, align="C")
    pdf.set_xy(left, top + pdf.epw)
    pdf.set_font("Report", size=9)
    pdf.cell(pdf.epw, 7, text=f"SE ({west + GRID_SIZE * step:.2f}, {south:.2f})", align="R")


class ReportChangedError(Exception):
    """The report or the requesting staff member is no longer eligible."""


def render(document: dict[str, Any], locale: str) -> bytes:
    pdf = FPDF()
    pdf.add_page()
    font = next((f for f in FONTS if f.is_file()), None)
    if font is None:
        msg = "Install DejaVu Sans before starting the report worker"
        raise FileNotFoundError(msg)
    pdf.add_font("Report", fname=font)
    pdf.set_text_shaping(True)
    arabic = locale == "ar"

    def line(value: str, size: int = 11) -> None:
        pdf.set_font("Report", size=size)
        pdf.multi_cell(
            0, 8, text=value, align="R" if arabic else "L", new_x=XPos.LMARGIN, new_y=YPos.NEXT
        )

    line(document["title"], 17)
    line(document["status"])
    line(document["disclaimer"])
    if arabic:
        line("نتائج الذكاء الاصطناعي لدعم القرار وتتطلب مراجعة بشرية.")
    stats = document["stats_snapshot"]
    for key, labels in LABELS.items():
        line(f"{labels[int(arabic)]}  {stats.get(key, 0)}")
    for grade, count in stats.get("grades", {}).items():
        line(f"{grade}   {count}")
        pdf.rect(10, pdf.get_y(), 160 * count / max(1, stats["buildings"]), 1, style="F")
    for price in stats.get("costs", []):
        line(f"{price['currency']}   {price['low']} – {price['high']}")
    for model in stats.get("models", []):
        line(f"{model['name']}   {model['version']}")
    if document["commentary"]:
        line(document["commentary"])
    if grid := stats.get("coverage_map"):
        pdf.add_page()
        pdf.set_x(pdf.l_margin)
        line(MAP_TITLE[int(arabic)], 17)
        line(MAP_KEY[int(arabic)])
        _coverage(pdf, grid)
    return bytes(pdf.output())


async def _source(conn: Connection, job: Job) -> dict[str, Any]:
    row = await (
        await conn.execute(
            """
       SELECT jsonb_build_object('title',r.title,'status',r.status,'disclaimer',r.disclaimer,
           'commentary',r.commentary,'stats_snapshot',r.stats_snapshot,
           'agency',author.agency_id,'correlation',j.correlation_id)
       FROM processing_jobs j JOIN reports r ON r.incident_id=j.incident_id
       JOIN users author ON author.id=r.generated_by JOIN users u ON u.id=j.requested_by
       JOIN incident_agencies a ON a.agency_id=u.agency_id AND a.incident_id=j.incident_id
       JOIN role_permissions p ON p.role_code=u.role_code AND p.permission_code='report.generate'
       WHERE j.id=%s AND j.incident_id=%s AND j.job_type='REPORT' AND j.lease_token=%s
         AND j.status='RUNNING' AND j.lease_expires_at>now() AND u.status='ACTIVE'
         AND a.status='ACTIVE' AND r.id::text=j.payload->>'report_id'
         AND (r.status IN ('APPROVED','PUBLISHED') OR author.agency_id=u.agency_id)
       FOR UPDATE OF r,j
    """,
            (job.id, job.incident, job.token),
        )
    ).fetchone()
    if not row:
        raise ReportChangedError
    result: dict[str, Any] = row[0]
    return result


async def export(conn: Connection, storage: Quarantine, job: Job) -> None:
    identifier = UUID(job.payload["report_id"])
    key = f"incidents/{job.incident}/reports/{identifier}/{job.id}.pdf"
    async with conn.transaction():
        document = await _source(conn, job)
        done = await (
            await conn.execute(
                "SELECT FROM reports WHERE id=%s AND job_id=%s", (identifier, job.id)
            )
        ).fetchone()
        if done is not None:
            return
    data = await asyncio.to_thread(render, document, job.payload["locale"])
    await asyncio.to_thread(
        storage.client.put_object,
        Bucket=storage.bucket,
        Key=key,
        Body=data,
        ContentType="application/pdf",
    )
    async with conn.transaction():
        if await _source(conn, job) != document:
            raise ReportChangedError
        await conn.execute(
            "UPDATE reports SET pdf_storage_key=%s,job_id=%s WHERE id=%s", (key, job.id, identifier)
        )
        await conn.execute(
            """
           SELECT platform.append_event_worker(%s,'report.updated',1,
             jsonb_build_array(jsonb_build_object('agency',%s::uuid)),
             jsonb_build_object('report_id',%s::uuid,'status',%s::text),%s,NULL)
        """,
            (
                job.incident,
                document["agency"],
                identifier,
                document["status"],
                UUID(document["correlation"]),
            ),
        )
