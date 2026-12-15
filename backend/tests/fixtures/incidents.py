"""Valid staff request bodies for incident tests."""

AREA = {
    "type": "MultiPolygon",
    "coordinates": [
        [[[31.23, 30.04], [31.24, 30.04], [31.24, 30.05], [31.23, 30.05], [31.23, 30.04]]]
    ],
}
CREATE = {"name": "Delta", "severity": 2, "disaster_type": "FLOOD", "area": AREA}
ZONE: dict[str, object] = {
    "name": "Assembly",
    "zone_type": "STAGING_AREA",
    "geom": {"type": "Point", "coordinates": [31.235, 30.045]},
}
