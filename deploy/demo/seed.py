"""Load the demo scene as the database owner. Run by demo.sh inside the backend image.

Streets and building outlines come from OpenStreetMap; the before and after pictures of the second
incident are real satellite images. Every person, number, grade and event is made up.
"""

from __future__ import annotations

import asyncio
import hashlib
import io
import json
import math
import os
import sys
import uuid
from collections import defaultdict
from pathlib import Path
from typing import Any, NamedTuple

import boto3
import numpy as np
import psycopg
import rasterio
import scene
from dice import Dice
from PIL import Image
from psycopg import sql
from rasterio.transform import from_bounds
from rescuevision_api.core.passwords import PasswordHasher

CACHE = Path("/cache")
KMH = {
    "motorway": 60,
    "trunk": 55,
    "primary": 45,
    "secondary": 38,
    "tertiary": 32,
    "residential": 24,
    "unclassified": 24,
    "service": 14,
}
CLASS = {
    "motorway": "PRIMARY",
    "trunk": "PRIMARY",
    "primary": "PRIMARY",
    "secondary": "SECONDARY",
    "tertiary": "SECONDARY",
    "service": "SERVICE",
}
WIDTH = {"PRIMARY": 14, "SECONDARY": 10, "RESIDENTIAL": 6, "SERVICE": 4}
Point = tuple[float, float]


def metres(a: Point, b: Point) -> float:
    x = math.radians(b[0] - a[0]) * math.cos(math.radians((a[1] + b[1]) / 2))
    return 6371008.8 * math.hypot(x, math.radians(b[1] - a[1]))


def line(points: list[Point]) -> str:
    return "SRID=4326;LINESTRING(" + ",".join(f"{x} {y}" for x, y in points) + ")"


def ring(points: list[Point]) -> str:
    return "SRID=4326;POLYGON((" + ",".join(f"{x} {y}" for x, y in points) + "))"


def say(text: str) -> None:
    sys.stdout.write(text + "\n")


def spot(lon: float, lat: float) -> str:
    return f"SRID=4326;POINT({lon} {lat})"


def box(west: float, south: float, east: float, north: float) -> str:
    return ring([(west, south), (east, south), (east, north), (west, north), (west, south)])


Corners = dict[int, Point]
Edge = tuple[dict[str, Any], list[int]]


def cut(way: dict[str, Any], used: dict[int, int], inside: set[int]) -> list[Edge]:
    """One street as the pieces between its crossings, inside the demo area only."""
    edges: list[Edge] = []
    part: list[int] = []
    for node in way["nodes"]:
        if node not in inside:
            part = []
            continue
        part.append(node)
        if len(part) > 1 and used[node] > 1:
            if part[0] != node:
                edges.append((way, part))
            part = [node]
    return edges


def street_map() -> tuple[Corners, list[Edge]]:
    data = json.loads((CACHE / "cairo_roads.json").read_text())["elements"]
    at = {e["id"]: (e["lon"], e["lat"]) for e in data if e["type"] == "node"}
    west, south, east, north = scene.AREA
    inside = {n for n, (x, y) in at.items() if west <= x <= east and south <= y <= north}
    ways = [
        w
        for w in data
        if w["type"] == "way" and w["tags"].get("highway", "").replace("_link", "") in KMH
    ]
    used: dict[int, int] = defaultdict(int)
    for way in ways:
        for index, node in enumerate(way["nodes"]):
            used[node] += 2 if index in {0, len(way["nodes"]) - 1} else 1
    return at, [edge for way in ways for edge in cut(way, used, inside)]


def reach(graph: dict[int, set[int]], start: int) -> set[int]:
    seen, queue = {start}, [start]
    while queue:
        for node in graph[queue.pop()] - seen:
            seen.add(node)
            queue.append(node)
    return seen


def connected(at: Corners, edges: list[Edge]) -> set[int]:
    """Only streets that can be entered and left again, so no plan ends in a dead pocket."""
    out: dict[int, set[int]] = defaultdict(set)
    back: dict[int, set[int]] = defaultdict(set)
    for way, part in edges:
        pairs = [(part[0], part[-1])]
        if way["tags"].get("oneway") != "yes":
            pairs.append((part[-1], part[0]))
        for a, b in pairs:
            out[a].add(b)
            back[b].add(a)
    middle = min(out, key=lambda n: metres(at[n], (31.2430, 30.0480)))
    return reach(out, middle) & reach(back, middle)


class Trouble(NamedTuple):
    """A bad stretch of road: where, how far it reaches, and how many street pieces it takes."""

    at: Point
    reach: float
    condition: str
    depth: int | None
    most: int


class Block(NamedTuple):
    points: list[Point]
    ref: str
    grade: str
    name: str | None
    use: str = "RESIDENTIAL"


class Loader:
    def __init__(self, db: psycopg.Connection[Any]) -> None:
        self.db = db
        self.dice = Dice("cairo")
        self.hashed = ""
        self.users: dict[str, uuid.UUID] = {}
        self.agencies: dict[str, uuid.UUID] = {}
        self.crews: dict[str, dict[str, Any]] = {}
        self.nodes: list[tuple[int, Point]] = []
        self.pictures: list[tuple[str, bytes, str]] = []

    def one(self, query: str, *values: object) -> Any:
        row = self.db.execute(query, values).fetchone()
        if row is None:
            raise LookupError(query)
        return row[0]

    def near(self, lon: float, lat: float) -> Point:
        """The street corner nearest to a place, so every place can be driven to."""
        return min((p for _, p in self.nodes), key=lambda p: metres(p, (lon, lat)))

    # People ---------------------------------------------------------------------------------
    def person(self, agency: str | None, role: str, email: str, name: str, title: str) -> uuid.UUID:
        number = len(self.users) + 1
        self.users[email] = self.one(
            """INSERT INTO users(agency_id,role_code,full_name,email,phone,password_hash,
              job_title,badge_number,status)
               VALUES (%s,%s,%s,%s,%s,%s,%s,%s,'ACTIVE') RETURNING id""",
            self.agencies.get(agency or ""),
            role,
            name,
            email,
            f"+20 2 0000 {1000 + number}",
            self.hashed,
            title,
            f"{(agency or 'RV')[:3]}-{100 + number}",
        )
        return self.users[email]

    def people(self) -> None:
        for kind, (name, phone) in scene.AGENCIES.items():
            self.agencies[kind] = self.one(
                """INSERT INTO agencies(name,agency_type,phone,jurisdiction) VALUES (%s,%s,%s,
                  ST_Multi(%s::geometry)) RETURNING id""",
                name,
                kind,
                phone,
                box(31.10, 29.95, 31.40, 30.18),
            )
        self.person(
            None,
            "PLATFORM_ADMIN",
            "admin@platform.demo",
            "Amira Saleem",
            "Platform Administrator",
        )
        for agency, role, login, name, title in scene.STAFF:
            self.person(agency, role, f"{login}@{scene.DOMAIN[agency]}", name, title)

    def crew(self) -> None:
        titles = {
            scene.EMS: "Paramedic",
            scene.FIRE: "Firefighter",
            scene.POLICE: "Police Officer",
            scene.GOV: "Field Officer",
        }
        for agency, team, kind, sign, vehicle, depth, members, lon, lat in scene.CREWS:
            home = self.near(lon, lat)
            team_id = self.one(
                """INSERT INTO teams(agency_id,name,team_type,home_base,status) VALUES (%s,%s,%s,
                  %s,'DEPLOYED') RETURNING id""",
                self.agencies[agency],
                team,
                kind,
                spot(*home),
            )
            car = self.one(
                """INSERT INTO vehicles(agency_id,team_id,call_sign,vehicle_type,plate_number,
                  max_water_depth_cm,status)
                              VALUES (%s,%s,%s,%s,%s,%s,'IN_USE') RETURNING id""",
                self.agencies[agency],
                team_id,
                sign,
                vehicle,
                f"DEMO {sign[-2:]}",
                depth,
            )
            ids = []
            for index, name in enumerate(members):
                login = sign.lower().replace("-", "") + ("" if index == 0 else "b")
                email = f"{login}@{scene.DOMAIN[agency]}"
                ids.append(self.person(agency, "FIELD_RESPONDER", email, name, titles[agency]))
                self.db.execute(
                    "INSERT INTO team_members(team_id,user_id,is_leader) VALUES (%s,%s,%s)",
                    (team_id, ids[-1], index == 0),
                )
            self.crews[sign] = {
                "agency": agency,
                "team": team_id,
                "vehicle": car,
                "lead": ids[0],
                "home": home,
            }

    # Streets --------------------------------------------------------------------------------
    def streets(self, incident: uuid.UUID) -> None:
        at, edges = street_map()
        core = connected(at, edges)
        known: dict[int, int] = {}
        for node in core:
            known[node] = self.one(
                "INSERT INTO road_nodes(incident_id,geom) VALUES (%s,%s) RETURNING id",
                incident,
                spot(*at[node]),
            )
            self.nodes.append((known[node], at[node]))
        rows = []
        for way, part in edges:
            if part[0] not in core or part[-1] not in core:
                continue
            tags = way["tags"]
            kind = tags["highway"].replace("_link", "")
            points = [at[n] for n in part]
            length = sum(metres(a, b) for a, b in zip(points, points[1:], strict=False))
            if length < 0.5:
                continue
            cls = CLASS.get(kind, "RESIDENTIAL")
            seconds = round(length / (KMH[kind] / 3.6) + 2, 2)
            oneway = tags.get("oneway") == "yes"
            rows.append(
                (
                    incident,
                    way["id"],
                    known[part[0]],
                    known[part[-1]],
                    line(points),
                    tags.get("name:en") or tags.get("name"),
                    cls,
                    WIDTH[cls],
                    tags.get("bridge") == "yes",
                    oneway,
                    round(length, 2),
                    seconds,
                    "UNKNOWN" if self.dice.share() < 0.012 else "CLEAR",
                    seconds,
                    -1 if oneway else seconds,
                )
            )
        with self.db.cursor() as cursor:
            cursor.executemany(
                """INSERT INTO road_segments(incident_id,osm_way_id,source,target,geom,name,
                  road_class,width_m,is_bridge,oneway,length_m,
                                  base_travel_s,condition,cost,reverse_cost,condition_updated_at)
                                  VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,
                                    now()-interval '40 minutes')""",
                rows,
            )
        say(f"streets: {len(known)} corners, {len(rows)} segments")

    def road_problem(self, incident: uuid.UUID, bad: Trouble, reporter: uuid.UUID) -> None:
        blocked = bad.condition == "BLOCKED"
        self.db.execute(
            """
          WITH hit AS (SELECT id FROM road_segments WHERE incident_id=%s AND
            ST_DWithin(geom::geography,%s::geography,%s)
                       ORDER BY geom::geography <-> %s::geography LIMIT %s),
          seen AS (INSERT INTO road_condition_observations(segment_id,condition,water_depth_cm,
            confidence,reported_by)
                   SELECT id,%s,%s,0.95,%s FROM hit)
          UPDATE road_segments s SET cost=CASE WHEN %s THEN -1 ELSE s.cost END,reverse_cost=CASE
            WHEN %s THEN -1 ELSE s.reverse_cost END
          FROM hit WHERE s.id=hit.id""",
            (
                incident,
                spot(*bad.at),
                bad.reach,
                spot(*bad.at),
                bad.most,
                bad.condition,
                bad.depth,
                reporter,
                blocked,
                blocked,
            ),
        )

    # First incident ---------------------------------------------------------------------------
    def cairo(self) -> uuid.UUID:
        lead = "commander@gov.demo"
        incident: uuid.UUID = self.one(
            """INSERT INTO incidents(code,name,disaster_type,severity,lead_agency_id,area,
              created_by,started_at)
               VALUES ('INC-2026-0007','Downtown Cairo Earthquake and Flash Flood','EARTHQUAKE',5,
                 %s,ST_Multi(%s::geometry),%s,now()-interval '3 hours') RETURNING id""",
            self.agencies[scene.GOV],
            box(*scene.AREA),
            self.users[lead],
        )
        self.streets(incident)
        self.crew()
        self.join(incident)
        self.places()
        self.field(incident)
        return incident

    def join(self, incident: uuid.UUID) -> None:
        for kind, agency in self.agencies.items():
            self.db.execute(
                """INSERT INTO incident_agencies(incident_id,agency_id,participation,status,
                  invited_by,joined_at)
                               VALUES (%s,%s,%s,'ACTIVE',%s,now()-interval '170 minutes')""",
                (
                    incident,
                    agency,
                    "LEAD" if kind == scene.GOV else "SUPPORT",
                    self.users["commander@gov.demo"],
                ),
            )

    def places(self) -> None:
        for name, kind, agency, total, free, lon, lat in scene.PLACES:
            self.db.execute(
                """INSERT INTO facilities(agency_id,name,facility_type,geom,capacity_total,
                  capacity_available) VALUES (%s,%s,%s,%s,%s,%s)""",
                (self.agencies[agency], name, kind, spot(*self.near(lon, lat)), total, free),
            )

    def citizens(self, count: int) -> list[uuid.UUID]:
        names = [
            "Ahmed Sayed",
            "Fatma Ali",
            "Mahmoud Reda",
            "Nesma Hamdy",
            "Walid Emad",
            "Ghada Nasser",
            "Samy Fahmy",
            "Iman Shaaban",
            "Hatem Saad",
            "Rasha Khalil",
            "Eman Ibrahim",
            "Ayman Galal",
            "Noha Selim",
            "Ashraf Mounir",
            "Doaa Kamel",
        ]
        return [
            self.one(
                """INSERT INTO citizens(phone,full_name,preferred_language,phone_verified_at)
                  VALUES (%s,%s,'en',now()-interval '1 day') RETURNING id""",
                f"+2010000000{index + 1:02d}",
                names[index % len(names)],
            )
            for index in range(count)
        ]

    def field(self, incident: uuid.UUID) -> None:
        user, db = self.users, self.db
        analyst, fire = user["analyst@gov.demo"], user["analyst@fire.demo"]
        for name, kind, area in scene.ZONES:
            db.execute(
                """INSERT INTO zones(incident_id,name,zone_type,geom,created_by) VALUES (%s,%s,%s,
                  %s,%s)""",
                (incident, name, kind, box(*area), user["commander@gov.demo"]),
            )
        missions: dict[str, uuid.UUID] = {}
        for agency, code, title, kind, priority, status, sign, lon, lat in scene.MISSIONS:
            chief = user[f"commander@{scene.DOMAIN[agency]}"]
            mission = self.one(
                """INSERT INTO missions(incident_id,agency_id,code,title,mission_type,priority,
                  status,target_geom,created_by,created_at,started_at)
                                  VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,now()-interval '150 minutes',
                                    CASE WHEN %s='IN_PROGRESS' THEN now()-interval '95 minutes'
                                    END) RETURNING id""",
                incident,
                self.agencies[agency],
                code,
                title,
                kind,
                priority,
                status,
                spot(*self.near(lon, lat)),
                chief,
                status,
            )
            missions[sign] = mission
            if status != "PLANNED":
                answered = status == "IN_PROGRESS" or sign == "ENG-01"
                db.execute(
                    """INSERT INTO mission_assignments(mission_id,team_id,vehicle_id,assigned_by,
                      assigned_at,response,responded_at)
                              VALUES (%s,%s,%s,%s,now()-interval '110 minutes',%s,CASE WHEN %s
                                THEN now()-interval '105 minutes' END)""",
                    (
                        mission,
                        self.crews[sign]["team"],
                        self.crews[sign]["vehicle"],
                        chief,
                        "ACCEPTED" if answered else "PENDING",
                        answered,
                    ),
                )
        self.damage(incident, analyst)

        # Hazards: water beside a live line, a fire beside fuel, and a wall leaning over a street.
        def hazard(
            kind: str,
            shape: str,
            state: tuple[int, str, int],
            reporter: uuid.UUID,
            **attributes: object,
        ) -> None:
            severity, status, minutes = state
            db.execute(
                """INSERT INTO hazards(incident_id,hazard_type,geom,severity,confidence,origin,
                  reported_by,status,attributes,observed_at,location_error_m)
                          VALUES (%s,%s,%s,%s,0.95,'RESPONDER_REPORTED',%s,%s,%s,
                            now()-make_interval(mins=>%s),6)""",
                (
                    incident,
                    kind,
                    shape,
                    severity,
                    reporter,
                    status,
                    json.dumps(attributes),
                    minutes,
                ),
            )

        def wide(lon: float, lat: float, reach: float, width: float) -> str:
            """The streets around a point as one polygon: what a flooded street looks like."""
            return self.one(
                """SELECT ST_AsEWKT((SELECT d.geom FROM
                  ST_Dump(ST_Union(ST_Buffer(ST_Intersection(s.geom,ST_Buffer(%s::geography,
                  %s)::geometry)::geography,%s)::geometry)) d
                               ORDER BY ST_Area(d.geom) DESC LIMIT 1)) FROM road_segments s WHERE
                                 s.incident_id=%s AND ST_DWithin(s.geom::geography,%s::geography,
                                 %s)
                               AND s.road_class IN ('PRIMARY','SECONDARY','RESIDENTIAL')""",
                spot(lon, lat),
                reach,
                width,
                incident,
                spot(lon, lat),
                reach,
            )

        def around(lon: float, lat: float, size: float) -> str:
            return self.one(
                "SELECT ST_AsEWKT(ST_Buffer(%s::geography,%s)::geometry)", spot(lon, lat), size
            )

        crew = {sign: value["lead"] for sign, value in self.crews.items()}
        hazard(
            "FLOOD_WATER",
            wide(31.2384, 30.0465, 75, 7),
            (5, "CONFIRMED", 85),
            crew["PAT-11"],
            water_depth_cm=45,
        )
        hazard(
            "FLOOD_WATER",
            wide(31.2446, 30.0428, 90, 7),
            (3, "CONFIRMED", 60),
            crew["CMD-01"],
            water_depth_cm=25,
        )
        hazard("FIRE", around(31.2489, 30.0456, 16), (5, "CONFIRMED", 70), crew["ENG-04"])
        hazard("SMOKE", around(31.2493, 30.0461, 45), (2, "SUSPECTED", 40), crew["ENG-04"])
        hazard("COLLAPSE_RISK", around(31.2423, 30.0490, 10), (4, "CONFIRMED", 75), crew["RSQ-02"])
        hazard("GAS_LEAK", around(31.2408, 30.0519, 12), (3, "SUSPECTED", 25), fire)
        hazard("DEBRIS", around(31.2437, 30.0499, 11), (3, "CONFIRMED", 55), crew["RSQ-02"])
        for kind, shape, power, operator in (
            (
                "POWER_LINE",
                line([(31.23765, 30.0459), (31.2384, 30.0464), (31.2392, 30.0470)]),
                "ENERGIZED",
                "11 kV feeder",
            ),
            ("TRANSFORMER", spot(31.2377, 30.0459), "ENERGIZED", "Kiosk T-18"),
            ("SUBSTATION", spot(31.2505, 30.0530), "DE_ENERGIZED", "East substation"),
            ("FUEL_STATION", spot(31.2491, 30.0457), "UNKNOWN", "Fuel station"),
            (
                "GAS_PIPELINE",
                line([(31.2400, 30.0523), (31.2417, 30.0519), (31.2436, 30.0522)]),
                "UNKNOWN",
                "Gas main G-4",
            ),
        ):
            db.execute(
                """INSERT INTO infrastructure_assets(incident_id,asset_type,geom,voltage_kv,
                  operator,power_state,state_updated_at) VALUES (%s,%s,%s,%s,%s,%s,now()-interval
                  '50 minutes')""",
                (incident, kind, shape, 11 if kind == "POWER_LINE" else None, operator, power),
            )
        for lon, lat, reach, condition, depth, most, sign in (
            (31.2384, 30.0465, 75, "FLOODED", 45, 9, "PAT-11"),
            (31.2446, 30.0428, 90, "FLOODED", 25, 9, "CMD-01"),
            (31.2437, 30.0499, 45, "DEBRIS", None, 4, "RSQ-02"),
            (31.2431, 30.0487, 40, "BLOCKED", None, 2, "RSQ-02"),
            (31.2467, 30.0506, 40, "DAMAGED", None, 3, "PAT-16"),
            (31.2404, 30.0497, 40, "BLOCKED", None, 2, "PAT-16"),
        ):
            bad = Trouble((lon, lat), reach, condition, depth, most)
            self.road_problem(incident, bad, crew[sign])
        db.execute(
            """INSERT INTO responder_last_positions(user_id,geom,accuracy_m,recorded_at,
              incident_id) SELECT u,%s,4,now(),%s FROM unnest(%s::uuid[]) u""",
            (spot(31.2384, 30.0465), incident, [crew["PAT-11"]]),
        )
        alerts = db.execute(
            "SELECT count(*) FROM evaluate_hazard_rules(%s)", (incident,)
        ).fetchone()
        say(f"compound alerts: {alerts}")
        # Crews work from the edge of a danger zone: every meeting point moves to an open corner.
        corner = sql.SQL("""(SELECT n.geom FROM road_nodes n WHERE n.incident_id=%s
          AND NOT EXISTS (SELECT FROM road_segments s WHERE n.id IN (s.source,s.target)
            AND s.condition IN ('BLOCKED','HAZARD_CLOSED','FLOODED'))
          ORDER BY n.geom <-> {} LIMIT 1)""")
        db.execute(
            sql.SQL("UPDATE missions m SET target_geom={} WHERE m.incident_id=%s").format(
                corner.format(sql.SQL("m.target_geom"))
            ),
            (incident, incident),
        )
        db.execute(
            sql.SQL("UPDATE teams t SET home_base={}").format(
                corner.format(sql.SQL("t.home_base"))
            ),
            (incident,),
        )
        homes = {
            sign: self.db.execute(
                "SELECT ST_X(home_base),ST_Y(home_base) FROM teams WHERE id=%s", (value["team"],)
            ).fetchone()
            for sign, value in self.crews.items()
        }
        for sign, home in homes.items():
            db.execute(
                """INSERT INTO responder_positions(user_id,incident_id,mission_id,recorded_at,
                  geom,accuracy_m,speed_mps,battery_pct)
                          VALUES (%s,%s,%s,now(),%s,4.5,0,%s)""",
                (crew[sign], incident, missions.get(sign), spot(*home), self.dice.whole(55, 98)),
            )
        self.requests(incident, missions, crew)
        db.execute(
            """INSERT INTO sos_alerts(incident_id,user_id,location,message,status,triggered_at,
              location_error_m)
                      VALUES (%s,%s,%s,'Second collapse, crew member down',  'TRIGGERED',
                        now()-interval '4 minutes',5)""",
            (incident, crew["RSQ-02"], spot(31.24235, 30.04885)),
        )
        db.execute(
            """INSERT INTO sos_alerts(incident_id,user_id,location,message,status,triggered_at,
              acknowledged_by,acknowledged_at,location_error_m)
                      VALUES (%s,%s,%s,'Water rising around the vehicle','ACKNOWLEDGED',
                        now()-interval '22 minutes',%s,now()-interval '20 minutes',7)""",
            (incident, crew["PAT-11"], spot(31.2389, 30.0461), user["commander@police.demo"]),
        )
        self.inbox(incident, missions)

    def requests(
        self, incident: uuid.UUID, missions: dict[str, uuid.UUID], crew: dict[str, uuid.UUID]
    ) -> None:
        people = self.citizens(15)
        checker = self.users["analyst@ems.demo"]
        hospital = self.one("SELECT id FROM facilities WHERE name='Downtown General Hospital'")
        for index, (triage, status, count, source, note, lon, lat, sign) in enumerate(scene.CASES):
            request = None
            if source == "CITIZEN_REQUEST":
                request = self.one(
                    """INSERT INTO citizen_requests(citizen_id,incident_id,request_type,location,
                      location_accuracy_m,people_count,description,status,verified_by,verified_at,
                      created_at)
                                      VALUES (%s,%s,%s,%s,12,%s,%s,'CONVERTED',%s,now()-interval
                                        '80 minutes',now()-interval '95 minutes') RETURNING id""",
                    people[index % len(people)],
                    incident,
                    "TRAPPED" if triage == "IMMEDIATE" else "MEDICAL",
                    spot(lon, lat),
                    count,
                    note,
                    checker,
                )
            closed = status in {"RESCUED", "TRANSPORTED"}
            case = self.one(
                """INSERT INTO assistance_cases(incident_id,code,source,citizen_request_id,
                  reported_by,location,location_error_m,people_count,triage,status,priority_score,
                               assigned_mission_id,transported_to_facility_id,verified_by,
                                 verified_at,created_at,closed_at)
                               VALUES (%s,%s,%s,%s,%s,%s,8,%s,%s,%s,%s,%s,%s,%s,CASE WHEN %s THEN
                                 NULL ELSE now()-interval '75 minutes' END,
                               now()-make_interval(mins=>%s),CASE WHEN %s THEN now()-interval
                                 '15 minutes' END) RETURNING id""",
                incident,
                f"CASE-{101 + index:04d}",
                source,
                request,
                None if request else crew[sign or "RSQ-02"],
                spot(lon, lat),
                count,
                triage,
                status,
                {"IMMEDIATE": 95, "DELAYED": 62, "MINOR": 24, "UNTRIAGED": 48}[triage] + count,
                missions.get(sign or ""),
                hospital if status == "TRANSPORTED" else None,
                None if status == "DETECTED" else checker,
                status == "DETECTED",
                95 - index * 4,
                closed,
            )
            self.db.execute(
                """INSERT INTO case_events(case_id,event_type,note,actor_id,created_at) VALUES
                  (%s,'NOTE',%s,%s,now()-interval '30 minutes')""",
                (case, note, checker),
            )
        for index, (kind, count, words, lon, lat) in enumerate(scene.REQUESTS):
            self.db.execute(
                """INSERT INTO citizen_requests(citizen_id,incident_id,request_type,location,
                  location_accuracy_m,people_count,description,status,created_at)
                               VALUES (%s,%s,%s,%s,15,%s,%s,'RECEIVED',
                                 now()-make_interval(mins=>%s))""",
                (people[-1 - index], incident, kind, spot(lon, lat), count, words, 18 - index * 2),
            )

    def inbox(self, incident: uuid.UUID, missions: dict[str, uuid.UUID]) -> None:
        alerts = self.db.execute(
            "SELECT id,title,severity FROM compound_alerts WHERE incident_id=%s", (incident,)
        ).fetchall()
        staff = [
            self.users[f"{login}@{domain}"]
            for login in ("commander", "analyst")
            for domain in scene.DOMAIN.values()
        ]
        sos = self.one("SELECT id FROM sos_alerts WHERE status='TRIGGERED' LIMIT 1")
        for user in staff:
            for index, (alert, title, severity) in enumerate(alerts):
                self.db.execute(
                    """INSERT INTO notifications(user_id,incident_id,kind,title,body,severity,
                      alert_id,created_at,delivered_at)
                                   VALUES (%s,%s,'HAZARD_ALERT',%s,
                                     'Roads in the danger zone are closed. Plan another way in.',
                                     %s,%s,now()-make_interval(mins=>%s),now())""",
                    (user, incident, title, severity, alert, 60 - index * 9),
                )
            self.db.execute(
                """INSERT INTO notifications(user_id,incident_id,kind,title,body,severity,sos_id,
                  created_at,delivered_at)
                               VALUES (%s,%s,'SOS','notifications.sos.title',
                                 'notifications.sos.body',5,%s,now()-interval '4 minutes',
                                 now())""",
                (user, incident, sos),
            )
        for sign, mission in missions.items():
            self.db.execute(
                """INSERT INTO notifications(user_id,incident_id,kind,title,body,severity,
                  mission_id,created_at,delivered_at)
                               VALUES (%s,%s,'ASSIGNMENT','notifications.assignment.title',
                                 'notifications.assignment.body',3,%s,now()-interval
                                 '110 minutes',now())""",
                (self.crews[sign]["lead"], incident, mission),
            )

    def building(
        self,
        incident: uuid.UUID,
        block: Block,
        reviewer: uuid.UUID,
        run: uuid.UUID | None = None,
    ) -> None:
        floors = self.dice.pick([3, 4, 5, 5, 6, 7])
        building: uuid.UUID = self.one(
            """INSERT INTO buildings(incident_id,external_ref,footprint,floors,height_m,occupancy,
              construction,est_occupants,address,source)
                               VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,'OSM') RETURNING id""",
            incident,
            block.ref,
            ring(block.points),
            floors,
            floors * 3.1,
            block.use,
            self.dice.pick(["REINFORCED_CONCRETE", "MASONRY"]),
            floors * self.dice.whole(3, 9),
            block.name,
        )
        status = "CONFIRMED" if self.dice.share() < (0.3 if run else 0.7) else "PENDING"
        grades = ["NO_DAMAGE", "MINOR", "MAJOR", "DESTROYED"]
        weights = [
            math.exp(-1.6 * abs(index - grades.index(block.grade)) + self.dice.between(-0.4, 0.4))
            for index in range(4)
        ]
        shares = [round(weight / sum(weights), 3) for weight in weights] if run else [None] * 4
        self.db.execute(
            """INSERT INTO building_assessments(building_id,inference_run_id,assessed_by,method,
              damage_grade,p_no_damage,p_minor,p_major,p_destroyed,
                           review_status,reviewed_by,reviewed_at,created_at)
                           VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,CASE WHEN %s THEN
                             now()-interval '30 minutes' END,now()-interval '70 minutes')""",
            (
                building,
                run,
                None if run else reviewer,
                "AI_BEFORE_AFTER" if run else "FIELD_INSPECTION",
                block.grade,
                *shares,
                status,
                reviewer if status == "CONFIRMED" else None,
                status == "CONFIRMED",
            ),
        )

    def damage(self, incident: uuid.UUID, reviewer: uuid.UUID) -> None:
        shapes = json.loads((CACHE / "cairo_vector.json").read_text())["buildings"]
        streets = [
            (p, n)
            for n, p in self.db.execute(
                """SELECT name,ARRAY[ST_X(ST_LineInterpolatePoint(geom,.5)),
                  ST_Y(ST_LineInterpolatePoint(geom,.5))] FROM road_segments WHERE incident_id=%s
                  AND name IS NOT NULL""",
                (incident,),
            )
        ]
        total = 0
        seen: set[tuple[float, float]] = set()
        for index, shape in enumerate(shapes):
            points = [(x, y) for x, y in shape["ring"]]
            if shape["edge"] or len(points) < 4 or points[0] != points[-1] or points[0] in seen:
                continue
            seen.add(points[0])
            middle = (
                sum(p[0] for p in points) / len(points),
                sum(p[1] for p in points) / len(points),
            )
            near = min(((metres(middle, (x, y)) / size) for x, y, size in scene.EPICENTRES))
            if near > 1:
                continue
            chance = near + self.dice.between(-0.28, 0.28)
            grade = (
                "DESTROYED"
                if chance < 0.22
                else "MAJOR"
                if chance < 0.48
                else "MINOR"
                if chance < 0.78
                else "NO_DAMAGE"
            )
            street = min(streets, key=lambda s: metres(tuple(s[0]), middle))[1]
            address = f"{index % 90 + 1} {street}"
            self.building(incident, Block(points, f"tile-{index}", grade, address), reviewer)
            total += 1
        say(f"buildings: {total}")

    # Second incident --------------------------------------------------------------------------
    def exercise(self) -> uuid.UUID:
        """Real before and after satellite pictures. Grades follow how much each roof changed."""
        west, south, east, north = 36.9185, 37.5735, 36.9285, 37.5815
        reviewer = self.users["analyst@gov.demo"]
        incident: uuid.UUID = self.one(
            """INSERT INTO incidents(code,name,disaster_type,severity,lead_agency_id,area,
              created_by,started_at)
            VALUES ('INC-2026-0004','Kahramanmaras Earthquake (imagery exercise)','EARTHQUAKE',5,
              %s,ST_Multi(%s::geometry),%s,now()-interval '2 days') RETURNING id""",
            self.agencies[scene.GOV],
            box(west, south, east, north),
            self.users["commander@gov.demo"],
        )
        self.join(incident)
        frames = {
            "PRE_EVENT": np.asarray(Image.open(CACHE / "kmaras_before.png").convert("RGB")),
            "POST_EVENT": np.asarray(Image.open(CACHE / "kmaras_after.png").convert("RGB")),
        }
        rasters: list[uuid.UUID] = []
        for phase, pixels in frames.items():
            height, width, _ = pixels.shape
            session = self.one(
                """INSERT INTO capture_sessions(incident_id,source_type,phase,provider,coverage,
                  uploaded_by,status,captured_from,captured_to)
                                  VALUES (%s,'SATELLITE',%s,
                                    'Maxar Open Data Program (CC BY-NC 4.0)',%s,%s,'READY',%s,%s)
                                    RETURNING id""",
                incident,
                phase,
                box(west, south, east, north),
                reviewer,
                *(
                    ["2022-07-26T08:00:00Z"] * 2
                    if phase == "PRE_EVENT"
                    else ["2023-02-28T08:00:00Z"] * 2
                ),
            )
            memory = io.BytesIO()
            with rasterio.open(
                memory,
                "w",
                driver="GTiff",
                width=width,
                height=height,
                count=3,
                dtype="uint8",
                crs="EPSG:4326",
                transform=from_bounds(west, south, east, north, width, height),
                photometric="RGB",
                compress="deflate",
                tiled=True,
                blockxsize=512,
                blockysize=512,
                interleave="pixel",
            ) as target:
                target.write(np.transpose(pixels, (2, 0, 1)))
            key = self.store(incident, memory.getvalue(), "image/tiff")
            rasters.append(
                self.one(
                    """INSERT INTO raster_products(session_id,product_type,storage_key,
                      resolution_m,bounds) VALUES (%s,'ORTHOMOSAIC',%s,0.5,%s) RETURNING id""",
                    session,
                    key,
                    box(west, south, east, north),
                )
            )
            self.tiles(incident, session, phase, pixels, (west, south, east, north))
        run = self.run(incident, session, rasters)
        self.changed(run, incident, frames, (west, south, east, north), reviewer)
        for name, kind, lon, lat, total, free in (
            ("Exercise Field Hospital", "FIELD_HOSPITAL", 36.9205, 37.5805, 80, 52),
            ("Exercise Shelter", "SHELTER", 36.9270, 37.5745, 600, 388),
        ):
            self.db.execute(
                """INSERT INTO facilities(agency_id,name,facility_type,geom,capacity_total,
                  capacity_available) VALUES (%s,%s,%s,%s,%s,%s)""",
                (self.agencies[scene.GOV], name, kind, spot(lon, lat), total, free),
            )
        return incident

    def run(self, incident: uuid.UUID, session: uuid.UUID, rasters: list[uuid.UUID]) -> uuid.UUID:
        """The demo grades come from a plain pixel comparison, and say so where a model is named."""
        model = self.one("""INSERT INTO ai_models(name,version,task,architecture,
          training_datasets,is_active)
                            VALUES ('demo-pixel-change','0.1','DAMAGE_CLASSIFICATION',
                              'Pixel difference, demo data only','{}',false) RETURNING id""")
        job = self.one(
            """INSERT INTO processing_jobs(incident_id,session_id,job_type,status,progress_pct,
              requested_by,started_at,finished_at)
                          VALUES (%s,%s,'ANALYZE','SUCCEEDED',100,%s,now()-interval '80 minutes',
                            now()-interval '75 minutes') RETURNING id""",
            incident,
            session,
            self.users["analyst@gov.demo"],
        )
        run: uuid.UUID = self.one(
            """INSERT INTO inference_runs(job_id,model_id,pre_raster_id,post_raster_id,status,
              started_at,finished_at)
                          VALUES (%s,%s,%s,%s,'SUCCEEDED',now()-interval '80 minutes',
                            now()-interval '75 minutes') RETURNING id""",
            job,
            model,
            *rasters,
        )
        return run

    def store(self, incident: uuid.UUID, data: bytes, mime: str) -> str:
        key = f"incidents/{incident}/media/{uuid.uuid4()}"
        self.pictures.append((key, data, mime))
        return key

    def tiles(
        self,
        incident: uuid.UUID,
        session: uuid.UUID,
        phase: str,
        pixels: np.ndarray[Any, Any],
        bounds: tuple[float, float, float, float],
    ) -> None:
        west, south, east, north = bounds
        height, width, _ = pixels.shape
        count = 8
        for row in range(count):
            for column in range(count):
                top, bottom = height * row // count, height * (row + 1) // count
                left, right = width * column // count, width * (column + 1) // count
                picture = Image.fromarray(pixels[top:bottom, left:right]).resize(
                    ((right - left) * 4, (bottom - top) * 4), Image.Resampling.LANCZOS
                )
                memory = io.BytesIO()
                picture.save(memory, "JPEG", quality=88)
                data = memory.getvalue()
                area = box(
                    west + (east - west) * left / width,
                    north - (north - south) * bottom / height,
                    west + (east - west) * right / width,
                    north - (north - south) * top / height,
                )
                self.db.execute(
                    """INSERT INTO images(session_id,storage_key,sha256,width_px,height_px,
                      captured_at,gsd_cm,footprint) VALUES (%s,%s,%s,%s,%s,%s,12.5,%s)""",
                    (
                        session,
                        self.store(incident, data, "image/jpeg"),
                        hashlib.sha256(data).hexdigest(),
                        picture.width,
                        picture.height,
                        "2022-07-26T08:00:00Z" if phase == "PRE_EVENT" else "2023-02-28T08:00:00Z",
                        area,
                    ),
                )

    def changed(
        self,
        run: uuid.UUID,
        incident: uuid.UUID,
        frames: dict[str, np.ndarray[Any, Any]],
        bounds: tuple[float, float, float, float],
        reviewer: uuid.UUID,
    ) -> None:
        west, south, east, north = bounds
        before, after = (frames[p].astype("float32") for p in ("PRE_EVENT", "POST_EVENT"))
        before, after = ((f - f.mean((0, 1))) / f.std((0, 1)) for f in (before, after))
        gap = np.abs(before - after).mean(2)
        height, width = gap.shape
        found = []
        for way in json.loads((CACHE / "kmaras_buildings.json").read_text())["elements"]:
            points = [(p["lon"], p["lat"]) for p in way.get("geometry", [])]
            if (
                len(points) < 4
                or points[0] != points[-1]
                or not all(west < x < east and south < y < north for x, y in points)
            ):
                continue
            xs = [int((x - west) / (east - west) * width) for x, _ in points]
            ys = [int((north - y) / (north - south) * height) for _, y in points]
            patch = gap[min(ys) : max(ys) + 1, min(xs) : max(xs) + 1]
            if patch.size > 60:
                found.append((float(patch.mean()), points, way))
        found.sort(key=lambda row: -row[0])
        kinds = {
            "school": "SCHOOL",
            "hospital": "HOSPITAL",
            "mosque": "RELIGIOUS",
            "commercial": "COMMERCIAL",
            "retail": "COMMERCIAL",
        }
        for index, (_, points, way) in enumerate(found):
            part = index / len(found)
            grade = (
                "DESTROYED"
                if part < 0.18
                else "MAJOR"
                if part < 0.36
                else "MINOR"
                if part < 0.62
                else "NO_DAMAGE"
            )
            self.building(
                incident,
                Block(
                    points,
                    f"way-{way['id']}",
                    grade,
                    way["tags"].get("name"),
                    kinds.get(way["tags"].get("building", ""), "RESIDENTIAL"),
                ),
                reviewer,
                run,
            )
        say(f"exercise buildings: {len(found)}")

    def prices(self) -> None:
        self.db.execute("""
          INSERT INTO cost_estimates(building_id,assessment_id,cost_profile_id,floor_area_m2,
            repair_ratio_low,repair_ratio_high,cost_low,cost_high,currency,assumptions)
          SELECT b.id,a.id,p.id,b.area_m2*b.floors,r.ratio_low,r.ratio_high,
            b.area_m2*b.floors*u.cost_per_m2_low*r.ratio_low,
            b.area_m2*b.floors*u.cost_per_m2_high*r.ratio_high,p.currency,
                 jsonb_build_object('low_rate',u.cost_per_m2_low,'high_rate',u.cost_per_m2_high)
          FROM buildings b JOIN building_assessments a ON a.building_id=b.id AND a.is_current
            CROSS JOIN (SELECT * FROM cost_profiles ORDER BY id LIMIT 1) p
          JOIN cost_profile_unit_rates u ON u.profile_id=p.id AND u.occupancy=b.occupancy AND
            u.construction=b.construction
          JOIN cost_profile_repair_ratios r ON r.profile_id=p.id AND
            r.damage_grade=a.damage_grade""")


def upload(pictures: list[tuple[str, bytes, str]]) -> None:
    client = boto3.client(
        "s3",
        endpoint_url=os.environ["DEMO_S3"],
        aws_access_key_id=Path("/secrets/bucket/access").read_text(),
        aws_secret_access_key=Path("/secrets/bucket/secret").read_text(),
        region_name="us-east-1",
    )
    for key, data, mime in pictures:
        client.put_object(
            Bucket=os.environ.get("RV_S3_BUCKET", "rescuevision"),
            Key=key,
            Body=data,
            ContentType=mime,
        )
    say(f"files: {len(pictures)}")


def main() -> None:
    password = Path("/secrets/db/password").read_text()
    with psycopg.connect(
        host="db", dbname="rescuevision", user="postgres", password=password
    ) as db:
        if db.execute("SELECT count(*) FROM incidents").fetchone() != (0,):
            sys.exit("The demo data is already loaded. Use: demo.sh reset")
        loader = Loader(db)
        loader.hashed = asyncio.run(PasswordHasher().hash(scene.SIGN_IN))
        loader.people()
        loader.exercise()
        loader.cairo()  # last, so the newest incident leads every list
        loader.prices()
        upload(loader.pictures)
        db.execute("ANALYZE")


if __name__ == "__main__":
    main()
