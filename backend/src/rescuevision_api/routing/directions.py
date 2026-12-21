"""Turn a path's edges into street-level steps. Pure functions, no I/O."""

from collections.abc import Sequence

from rescuevision_api.routing.schemas import Leg, Step, Turn

STRAIGHT_DEG = 25
SLIGHT_DEG = 50
SHARP_DEG = 130
UTURN_DEG = 165


def _turn(before: float, after: float) -> Turn:
    """Classify the change of heading: positive is clockwise, so a right turn."""
    change = (after - before + 180) % 360 - 180
    size = abs(change)
    if size < STRAIGHT_DEG:
        return "CONTINUE"
    if size >= UTURN_DEG:
        return "UTURN"
    if size < SLIGHT_DEG:
        return "SLIGHT_RIGHT" if change > 0 else "SLIGHT_LEFT"
    if size < SHARP_DEG:
        return "RIGHT" if change > 0 else "LEFT"
    return "SHARP_RIGHT" if change > 0 else "SHARP_LEFT"


def steps(legs: Sequence[Leg]) -> list[Step]:
    """Join consecutive edges of one street; start a step at a turn or a new street."""
    result: list[Step] = []
    heading = 0.0
    for leg in legs:
        turn: Turn = _turn(heading, leg.heading_start) if result else "DEPART"
        heading = leg.heading_end
        same_street = bool(result) and result[-1].street == leg.street
        if same_street and turn in {"CONTINUE", "SLIGHT_LEFT", "SLIGHT_RIGHT"}:
            result[-1].length_m += leg.length_m
        else:
            result.append(Step(turn=turn, street=leg.street, length_m=leg.length_m, at=leg.start))
    return result
