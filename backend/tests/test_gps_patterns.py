"""Movement patterns of the demo GPS simulator: inside the work area, smooth and deterministic."""

import math

import pytest

from scripts.gps_patterns import (
    PATTERNS,
    WorkArea,
    along_route,
    pattern_for,
    position_at,
)
from seed_geo import SITE_AREAS


def metres(a: tuple[float, float], b: tuple[float, float]) -> float:
    lat = math.radians((a[1] + b[1]) / 2)
    return math.hypot((a[0] - b[0]) * 111_320 * math.cos(lat), (a[1] - b[1]) * 111_320)


AREAS = [WorkArea([tuple(p) for p in ring]) for ring in SITE_AREAS.values()]


@pytest.mark.parametrize("pattern", PATTERNS)
def test_every_pattern_stays_inside_the_area(pattern: str) -> None:
    for area in AREAS:
        for seed in (1, 7, 42):
            for t in range(0, 3601, 5):
                assert area.contains(position_at(pattern, area, seed, float(t))), (pattern, t)


@pytest.mark.parametrize("pattern", PATTERNS)
def test_patterns_move_smoothly(pattern: str) -> None:
    limit = 2.0 if pattern == "slew" else 15.0
    area = AREAS[1]
    for t in range(0, 1800, 5):
        step = metres(
            position_at(pattern, area, 3, float(t)), position_at(pattern, area, 3, t + 5.0)
        )
        assert step <= limit, (pattern, t, step)


def test_patterns_are_deterministic() -> None:
    area = AREAS[0]
    for pattern in PATTERNS:
        assert position_at(pattern, area, 5, 120.0) == position_at(pattern, area, 5, 120.0)
        assert position_at(pattern, area, 5, 0.0) != position_at(pattern, area, 6, 0.0)


def test_pattern_for_maps_types() -> None:
    assert pattern_for("excavator") == "dig"
    assert pattern_for("backhoe") == "dig"
    assert pattern_for("loader") == "shuttle"
    assert pattern_for("compactor") == "lanes"
    assert pattern_for("bulldozer") == "lanes"
    assert pattern_for("grader") == "passes"
    assert pattern_for("crane") == "slew"
    assert pattern_for("unknown") == "shuttle"


def test_along_route_reaches_the_end() -> None:
    route = [(26.0, 44.0), (26.001, 44.0), (26.001, 44.001)]
    total = metres(route[0], route[1]) + metres(route[1], route[2])

    start, done = along_route(route, 0.0)
    middle, middle_done = along_route(route, total / 2)
    end, end_done = along_route(route, total + 50)

    assert start == route[0] and done is False
    assert middle_done is False and metres(middle, route[1]) < total / 2
    assert end == route[-1] and end_done is True


def test_work_area_falls_back_to_circle() -> None:
    centre = (26.1, 44.43)
    area = WorkArea.from_point(centre, radius_m=120)

    assert area.contains(centre)
    assert not area.contains((26.1 + 200 / (111_320 * math.cos(math.radians(44.43))), 44.43))
