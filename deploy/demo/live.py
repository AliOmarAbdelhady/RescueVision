"""Keep the demo crews moving: each unit drives its own route, or a patrol loop, along real streets.

Positions are written the way the phone app reports them, so maps, ages and links behave as live.
"""

from __future__ import annotations

import math
import time
from pathlib import Path
from typing import Any

import psycopg
from dice import Dice

EVERY = 4.0  # seconds between reports
SPEED = 11.0  # metres per second, about 40 km/h
PAUSE = 6  # reports to wait at each end
Point = tuple[float, float]


def metres(a: Point, b: Point) -> float:
    x = math.radians(b[0] - a[0]) * math.cos(math.radians((a[1] + b[1]) / 2))
    return 6371008.8 * math.hypot(x, math.radians(b[1] - a[1]))


class Unit:
    def __init__(self, user: str, incident: str, mission: str | None, path: list[Point]) -> None:
        self.user, self.incident, self.mission, self.path = user, incident, mission, path
        self.dice = Dice(user)
        self.leg, self.done, self.wait, self.heading = 0, 0.0, self.dice.whole(0, 3), 0.0

    def step(self) -> tuple[Point, float]:
        if self.wait:
            self.wait -= 1
            return self.path[self.leg], 0.0
        left = SPEED * EVERY * self.dice.between(0.75, 1.1)
        while True:
            a, b = self.path[self.leg], self.path[self.leg + 1]
            size = metres(a, b)
            if self.done + left < size:
                self.done += left
                part = self.done / size
                self.heading = (
                    math.degrees(
                        math.atan2((b[0] - a[0]) * math.cos(math.radians(a[1])), b[1] - a[1])
                    )
                    % 360
                )
                return (a[0] + (b[0] - a[0]) * part, a[1] + (b[1] - a[1]) * part), SPEED
            left -= size - self.done
            self.leg, self.done = self.leg + 1, 0.0
            if self.leg == len(self.path) - 1:
                self.path.reverse()
                self.leg, self.wait = 0, PAUSE
                return self.path[0], 0.0


ROUTE = """
SELECT r.mission_id,ST_AsGeoJSON(r.geom)::jsonb->'coordinates' FROM routes r
JOIN mission_assignments a ON a.mission_id=r.mission_id AND a.released_at IS NULL
JOIN team_members t ON t.team_id=a.team_id AND t.left_at IS NULL
WHERE t.user_id=%s AND r.status='ACTIVE' ORDER BY r.computed_at DESC LIMIT 1"""
PATROL = """
WITH ends AS (
  SELECT (SELECT n.id FROM road_nodes n WHERE n.incident_id=%(i)s
            ORDER BY n.geom <-> p.geom LIMIT 1) AS a,
         (SELECT n.id FROM road_nodes n WHERE n.incident_id=%(i)s
            AND ST_DWithin(n.geom::geography,p.geom::geography,650)
            AND NOT ST_DWithin(n.geom::geography,p.geom::geography,350)
            ORDER BY md5(n.id::text||%(u)s) LIMIT 1) AS b
  FROM responder_last_positions p WHERE p.user_id=%(u)s::uuid)
SELECT ST_AsGeoJSON(ST_MakeLine(
  CASE WHEN d.node=s.source THEN s.geom ELSE ST_Reverse(s.geom) END ORDER BY d.path_seq
))::jsonb->'coordinates'
FROM ends, LATERAL pgr_dijkstra(format(
  'SELECT id,source,target,cost,reverse_cost FROM road_segments WHERE incident_id=%%L
   AND condition NOT IN (''HAZARD_CLOSED'',''FLOODED'',''BLOCKED'')',
  %(i)s::uuid),ends.a,ends.b) d
JOIN road_segments s ON s.id=d.edge"""
LEADERS = """
SELECT p.user_id::text,p.incident_id::text FROM responder_last_positions p
JOIN team_members t ON t.user_id=p.user_id AND t.is_leader
JOIN incidents i ON i.id=p.incident_id WHERE i.status='ACTIVE'"""
REPORT = """
INSERT INTO responder_positions(user_id,incident_id,mission_id,recorded_at,geom,accuracy_m,
  speed_mps,heading_deg,battery_pct)
VALUES (%s,%s,%s,now(),ST_SetSRID(ST_Point(%s,%s),4326),4,%s,%s,82)"""


def load(db: psycopg.Connection[Any], old: dict[str, Unit]) -> dict[str, Unit]:
    units = {}
    rows = db.execute(LEADERS).fetchall()
    for user, incident in rows:
        found = db.execute(ROUTE, (user,)).fetchone()
        mission, path = (str(found[0]), found[1]) if found else (None, None)
        known = old.get(user)
        if (
            known
            and known.mission == mission
            and (
                path is None or {tuple(path[0]), tuple(path[-1])} == {known.path[0], known.path[-1]}
            )
        ):
            units[user] = known
            continue
        if path is None:
            row = db.execute(PATROL, {"i": incident, "u": user}).fetchone()
            path = row and row[0]
        if path and len(path) > 1:
            units[user] = Unit(user, incident, mission, [(x, y) for x, y in path])
    return units


def main() -> None:
    password = Path("/secrets/db/password").read_text()
    with psycopg.connect(
        host="db", dbname="rescuevision", user="postgres", password=password, autocommit=True
    ) as db:
        units: dict[str, Unit] = {}
        turn = 0
        while True:
            began = time.monotonic()
            if turn % 5 == 0:  # a newly sent route is picked up within twenty seconds
                units = load(db, units)
            for unit in units.values():
                (lon, lat), speed = unit.step()
                db.execute(
                    REPORT,
                    (
                        unit.user,
                        unit.incident,
                        unit.mission,
                        lon,
                        lat,
                        speed,
                        round(unit.heading, 1) % 360,
                    ),
                )
            turn += 1
            time.sleep(max(0.5, EVERY - (time.monotonic() - began)))


if __name__ == "__main__":
    main()
