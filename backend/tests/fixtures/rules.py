"""An incident-independent rule for administration tests."""

RULE = {
    "code": "FIRE_NEAR_SMOKE",
    "name": "Fire near smoke",
    "description": "A fire overlaps a smoke observation.",
    "primary_hazard_type": "FIRE",
    "secondary_kind": "HAZARD",
    "secondary_types": ["SMOKE"],
    "max_distance_m": 20,
    "danger_buffer_m": 30,
    "resulting_severity": 3,
    "closes_roads": True,
    "warning_template": "Check smoke near {street}.",
}
