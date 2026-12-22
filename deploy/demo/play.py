"""Finish the demo through the real API: two-step sign-in, planned routes and written reports.

Doing this through the service, and not with SQL, means the demo only holds what the product can do.
"""

from __future__ import annotations

import os
import sys
import time
import uuid
from typing import Any

import httpx
import pyotp
import scene

API = "http://api:8000/api/v1"
# The public demo accepts passwords only from this script (deploy/demo/public.py).
LOADER = {"X-Demo-Loader": os.environ.get("DEMO_LOADER", "")}
ROUTES = {
    scene.EMS: {
        "M-101": "Downtown General Hospital",
        "M-102": "Opera Field Hospital",
        "M-103": "Abdeen Emergency Hospital",
    },
    scene.FIRE: {"M-201": None, "M-202": None, "M-203": None},
    scene.POLICE: {"M-301": None, "M-302": "Downtown General Hospital"},
    scene.GOV: {"M-402": None},
}


def say(text: str) -> None:
    sys.stdout.write(text + "\n")


def check(response: httpx.Response) -> Any:
    if response.is_error:
        request = response.request
        sys.exit(f"{request.method} {request.url.path}: {response.status_code} {response.text}")
    return response.json()


def key() -> dict[str, str]:
    return {"Idempotency-Key": str(uuid.uuid4())}


def sign_in(client: httpx.Client, email: str) -> dict[str, str]:
    """A first sign-in for a role that needs a second step, so the demo opens on the dashboard."""
    body = {"email": email, "password": scene.SIGN_IN, "client_type": "MOBILE"}
    headers = {
        "Authorization": "Bearer " + check(client.post("/auth/login", json=body))["access_token"]
    }
    address = check(client.post("/me/mfa/enroll", headers=headers))["provisioning_uri"]
    code = pyotp.parse_uri(address).now()
    check(client.post("/me/mfa/confirm", headers=headers, json={"code": code}))
    return headers


def rows(
    client: httpx.Client, path: str, headers: dict[str, str], **query: object
) -> list[dict[str, Any]]:
    found: list[dict[str, Any]] = check(
        client.get(path, headers=headers, params={"limit": 100, **query})
    )["items"]
    return found


def plan(client: httpx.Client, incident: str, agency: str, headers: dict[str, str]) -> int:
    root = f"/incidents/{incident}"
    board = check(client.get(root + "/map", headers=headers))["features"]
    marks = {
        f["properties"]["name"]: f
        for f in board
        if f["properties"]["layer"] in {"facility", "mission"}
    }
    units = {u["call_sign"]: u for u in rows(client, root + "/positions/latest", headers)}
    vehicles = {v["call_sign"]: v["id"] for v in rows(client, "/vehicles", headers)}
    missions = {m["code"]: m for m in rows(client, root + "/missions", headers)}
    signs = {code: sign for _, code, _, _, _, _, sign, _, _ in scene.MISSIONS}
    saved = 0
    for code, place in ROUTES[agency].items():
        mission, sign = missions[code], signs[code]
        scene_at = marks[mission["title"]]["geometry"]["coordinates"]
        body: dict[str, Any] = {
            "mission_id": mission["id"],
            "vehicle_id": vehicles[sign],
            "algorithm": "ASTAR",
        }
        if place:  # carrying people from the scene to a hospital
            body |= {
                "origin": {"lon": scene_at[0], "lat": scene_at[1]},
                "destination_facility_id": marks[place]["id"],
            }
        else:
            body |= {
                "origin": units[sign]["geom"],
                "destination": {"lon": scene_at[0], "lat": scene_at[1]},
            }
        options = check(client.post(root + "/routes/plan", headers=headers, json=body))["options"]
        if not options:
            say(f"{code}: no safe route")
            continue
        best = options[0]
        check(
            client.post(
                root + "/routes",
                headers=headers,
                json={**body, "rank": best["rank"], "segment_ids": best["segment_ids"]},
            )
        )
        saved += 1
    return saved


def report(
    client: httpx.Client,
    incident: str,
    paper: tuple[str, str],
    headers: dict[str, str],
    share_with: list[str] | None,
) -> None:
    """Write and submit a report; one with partners to share it with is also published."""
    kind, title = paper
    root = f"/incidents/{incident}/reports"
    made = check(
        client.post(
            root,
            headers={**headers, **key()},
            json={"report_type": kind, "title": title, "locale": "en"},
        )
    )
    item = f"{root}/{made.get('report_id') or made['id']}"
    for _ in range(60):
        if check(client.get(item, headers=headers))["stats_snapshot"]:
            break
        time.sleep(0.5)
    check(client.post(item + "/submit", headers={**headers, **key()}, json={}))
    if share_with is not None:
        check(
            client.post(
                item + "/approve",
                headers={**headers, **key()},
                json={"review_note": "Figures checked with all four services."},
            )
        )
        check(client.post(item + "/publish", headers={**headers, **key()}, json={}))
        check(
            client.post(
                item + "/shares", headers={**headers, **key()}, json={"agency_ids": share_with}
            )
        )


def main() -> None:
    with httpx.Client(base_url=API, timeout=30, headers=LOADER) as client:
        chiefs = {
            agency: sign_in(client, f"commander@{domain}")
            for agency, domain in scene.DOMAIN.items()
        }
        for email in [
            "admin@platform.demo",
            *(f"admin@{domain}" for domain in scene.DOMAIN.values()),
        ]:
            sign_in(client, email)
        lead = chiefs[scene.GOV]
        incidents = {row["code"]: row["id"] for row in rows(client, "/incidents", lead)}
        cairo, exercise = incidents["INC-2026-0007"], incidents["INC-2026-0004"]
        for agency, headers in chiefs.items():
            say(f"{agency} routes: {plan(client, cairo, agency, headers)}")
        partners = [
            row["agency_id"]
            for row in check(client.get(f"/incidents/{cairo}", headers=lead))["agencies"]
            if row["participation"] != "LEAD"
        ]
        situation = ("SITUATION_REPORT", "Situation report, first three hours")
        report(client, cairo, situation, lead, partners)
        report(client, cairo, ("CASUALTY_SUMMARY", "People helped so far"), lead, None)
        damage = ("DAMAGE_AND_COST", "Damage and repair cost by block")
        report(client, exercise, damage, lead, partners)
        say("reports: 3")


if __name__ == "__main__":
    main()
