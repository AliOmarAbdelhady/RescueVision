"""Turn-by-turn steps from directed edges."""

import pytest
from rescuevision_api.core.inputs import Point
from rescuevision_api.routing.directions import steps
from rescuevision_api.routing.schemas import Leg

HERE = Point(lon=31.24, lat=30.04)


def _leg(street: str | None, start: float, end: float | None = None, length: float = 100) -> Leg:
    return Leg(
        street=street,
        length_m=length,
        start=HERE,
        heading_start=start,
        heading_end=start if end is None else end,
    )


def test_edges_of_one_street_become_one_step() -> None:
    (step,) = steps([_leg("Tahrir St", 90), _leg("Tahrir St", 95, length=50)])
    assert (step.turn, step.street, step.length_m) == ("DEPART", "Tahrir St", 150)


@pytest.mark.parametrize(
    ("before", "after", "turn"),
    [
        (0, 90, "RIGHT"),
        (0, 270, "LEFT"),
        (350, 10, "CONTINUE"),
        (0, 35, "SLIGHT_RIGHT"),
        (0, 325, "SLIGHT_LEFT"),
        (0, 140, "SHARP_RIGHT"),
        (0, 220, "SHARP_LEFT"),
        (10, 190, "UTURN"),
    ],
)
def test_a_new_street_says_which_way_to_turn(before: float, after: float, turn: str) -> None:
    assert [s.turn for s in steps([_leg("A", before), _leg("B", after)])] == ["DEPART", turn]


def test_a_corner_on_the_same_street_is_its_own_step() -> None:
    assert [s.turn for s in steps([_leg("A", 0), _leg("A", 90)])] == ["DEPART", "RIGHT"]


def test_a_curve_inside_an_edge_is_not_a_turn() -> None:
    assert len(steps([_leg("A", 0, end=90), _leg("A", 95)])) == 1


def test_no_edges_give_no_steps() -> None:
    assert steps([]) == []
