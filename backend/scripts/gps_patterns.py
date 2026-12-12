"""How demo machines move on a site, as pure functions of time (no I/O).

Every pattern works in a local metric frame (u along the work area's long side, v across it,
in metres from its centre) and is mapped back to (lng, lat). A pattern's anchors come from the
machine's ``seed`` (its id), so machines on one site work in different spots, and the same
(seed, t) always gives the same point.
"""

import math
import random
from dataclasses import dataclass, field
from functools import cached_property

Point = tuple[float, float]

PATTERNS = ("dig", "shuttle", "lanes", "passes", "slew")
ROUTE_SPEED_MPS = 11.0  # about 40 km/h on the road between depot and site
PATTERN_SPEED_MPS = 2.0  # walking pace on site
_METRES_PER_DEGREE = 111_320.0
_MARGIN_M = 10.0

_TYPE_PATTERNS = {
    "excavator": "dig",
    "backhoe": "dig",
    "loader": "shuttle",
    "compactor": "lanes",
    "bulldozer": "lanes",
    "dozer": "lanes",
    "grader": "passes",
    "crane": "slew",
}


def pattern_for(equipment_type: str) -> str:
    """The movement pattern of a machine type; anything unknown shuttles."""
    return _TYPE_PATTERNS.get(equipment_type.strip().lower(), "shuttle")


def _metres(a: Point, b: Point) -> float:
    lat = math.radians((a[1] + b[1]) / 2)
    return math.hypot(
        (a[0] - b[0]) * _METRES_PER_DEGREE * math.cos(lat), (a[1] - b[1]) * _METRES_PER_DEGREE
    )


@dataclass(frozen=True)
class WorkArea:
    """A closed ring of (lng, lat) points: the ground a site's machines work on."""

    ring: list[Point] = field(hash=False)

    @classmethod
    def from_point(cls, centre: Point, radius_m: float = 120.0) -> "WorkArea":
        """A 16-sided circle around a point, for sites that have no drawn work area."""
        lng, lat = centre
        per_lng = _METRES_PER_DEGREE * math.cos(math.radians(lat))
        ring = [
            (
                lng + radius_m * math.cos(2 * math.pi * k / 16) / per_lng,
                lat + radius_m * math.sin(2 * math.pi * k / 16) / _METRES_PER_DEGREE,
            )
            for k in range(16)
        ]
        return cls([*ring, ring[0]])

    def contains(self, point: Point) -> bool:
        x, y = point
        inside = False
        for (x1, y1), (x2, y2) in zip(self.ring, self.ring[1:], strict=False):
            if (y1 > y) != (y2 > y) and x < x1 + (y - y1) * (x2 - x1) / (y2 - y1):
                inside = not inside
        return inside

    @cached_property
    def _frame(self) -> tuple[Point, float, float, float]:
        """Centre (lng, lat), metres per degree of lng, and the long side's unit vector (ux, uy)."""
        points = self.ring[:-1]
        centre = (sum(p[0] for p in points) / len(points), sum(p[1] for p in points) / len(points))
        per_lng = _METRES_PER_DEGREE * math.cos(math.radians(centre[1]))
        a, b = max(zip(self.ring, self.ring[1:], strict=False), key=lambda e: _metres(*e))
        dx, dy = (b[0] - a[0]) * per_lng, (b[1] - a[1]) * _METRES_PER_DEGREE
        length = math.hypot(dx, dy) or 1.0
        return centre, per_lng, dx / length, dy / length

    def to_point(self, u: float, v: float) -> Point:
        (lng, lat), per_lng, ux, uy = self._frame
        east, north = u * ux - v * uy, u * uy + v * ux
        return (lng + east / per_lng, lat + north / _METRES_PER_DEGREE)

    def _to_uv(self, point: Point) -> Point:
        (lng, lat), per_lng, ux, uy = self._frame
        east, north = (point[0] - lng) * per_lng, (point[1] - lat) * _METRES_PER_DEGREE
        return (east * ux + north * uy, -east * uy + north * ux)

    @cached_property
    def box(self) -> tuple[float, float]:
        """Half-length and half-width (metres) of a box around the centre that fits inside the area,
        with a margin."""
        uv = [self._to_uv(p) for p in self.ring]
        half_u = max(abs(u) for u, _ in uv) - _MARGIN_M
        half_v = max(abs(v) for _, v in uv) - _MARGIN_M
        for _ in range(60):
            corners = [(su * half_u, sv * half_v) for su in (-1, 1) for sv in (-1, 1)]
            if all(self.contains(self.to_point(u, v)) for u, v in corners):
                break
            half_u, half_v = half_u * 0.93, half_v * 0.93
        return max(half_u, 1.0), max(half_v, 1.0)


def _clamp(value: float, limit: float) -> float:
    return max(-limit, min(limit, value))


def _triangle(distance: float, length: float) -> float:
    """Back and forth along [0, length]: continuous, constant speed."""
    if length <= 0:
        return 0.0
    phase = distance % (2 * length)
    return phase if phase <= length else 2 * length - phase


def _smooth(x: float) -> float:
    return x * x * (3 - 2 * x)


def _anchor(rng: random.Random, half_u: float, half_v: float, keep: float) -> Point:
    return (
        rng.uniform(-max(half_u - keep, 0), max(half_u - keep, 0)),
        rng.uniform(-max(half_v - keep, 0), max(half_v - keep, 0)),
    )


def _dig(area: WorkArea, rng: random.Random, t: float) -> Point:
    """Arc between a dig face and a spoil pile about 25 m apart, a minute per round trip."""
    half_u, half_v = area.box
    face = _anchor(rng, half_u, half_v, 15.0)
    angle = rng.uniform(0, 2 * math.pi)
    pile = (
        _clamp(face[0] + 25 * math.cos(angle), half_u - 5),
        _clamp(face[1] + 25 * math.sin(angle), half_v - 5),
    )
    s = (1 - math.cos(2 * math.pi * t / 60.0)) / 2
    dx, dy = pile[0] - face[0], pile[1] - face[1]
    length = math.hypot(dx, dy) or 1.0
    bulge = 4.0 * math.sin(math.pi * s)
    u = face[0] + dx * s - dy / length * bulge
    v = face[1] + dy * s + dx / length * bulge
    return area.to_point(_clamp(u, half_u), _clamp(v, half_v))


def _shuttle(area: WorkArea, rng: random.Random, t: float) -> Point:
    """Back and forth between a pile and a truck spot about 60 m apart, pausing at each end."""
    half_u, half_v = area.box
    start = _anchor(rng, half_u, half_v, 20.0)
    angle = rng.uniform(0, 2 * math.pi)
    end = (
        _clamp(start[0] + 60 * math.cos(angle), half_u),
        _clamp(start[1] + 60 * math.sin(angle), half_v),
    )
    travel, pause = 40.0, 10.0
    phase = (t + rng.uniform(0, 100)) % (2 * (travel + pause))
    if phase < pause:
        s = 0.0
    elif phase < pause + travel:
        s = _smooth((phase - pause) / travel)
    elif phase < 2 * pause + travel:
        s = 1.0
    else:
        s = 1.0 - _smooth((phase - 2 * pause - travel) / travel)
    return area.to_point(start[0] + (end[0] - start[0]) * s, start[1] + (end[1] - start[1]) * s)


def _lanes(area: WorkArea, rng: random.Random, t: float) -> Point:
    """Parallel strips 4 m apart along the long side, up to six per machine, back and forth."""
    half_u, half_v = area.box
    spacing = 4.0
    count = max(1, min(6, int(2 * half_v // spacing)))
    band = (count - 1) * spacing
    first = rng.uniform(-half_v, half_v - band) if 2 * half_v > band else -band / 2
    path: list[Point] = []
    for lane in range(count):
        v = first + lane * spacing
        ends = [(-half_u, v), (half_u, v)]
        path.extend(ends if lane % 2 == 0 else ends[::-1])
    lengths = [math.dist(a, b) for a, b in zip(path, path[1:], strict=False)]
    distance = _triangle(t * 1.5 + rng.uniform(0, 500), sum(lengths))
    for (a, b), length in zip(zip(path, path[1:], strict=False), lengths, strict=False):
        if distance <= length:
            s = distance / length if length else 0.0
            return area.to_point(a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s)
        distance -= length
    return area.to_point(*path[-1])


def _passes(area: WorkArea, rng: random.Random, t: float) -> Point:
    """Long passes along the work area's long side, at walking pace."""
    half_u, half_v = area.box
    v = rng.uniform(-half_v, half_v)
    u = _triangle(t * PATTERN_SPEED_MPS + rng.uniform(0, 1000), 2 * half_u) - half_u
    return area.to_point(u, v)


def _slew(area: WorkArea, rng: random.Random, t: float) -> Point:
    """A crane barely moves: a 2.5 m circle around where it stands, a minute per turn."""
    half_u, half_v = area.box
    centre = _anchor(rng, half_u, half_v, 5.0)
    angle = 2 * math.pi * t / 60.0 + rng.uniform(0, 2 * math.pi)
    return area.to_point(centre[0] + 2.5 * math.cos(angle), centre[1] + 2.5 * math.sin(angle))


_MOVES = {"dig": _dig, "shuttle": _shuttle, "lanes": _lanes, "passes": _passes, "slew": _slew}


def position_at(pattern: str, area: WorkArea, seed: int, t: float) -> Point:
    """Where a machine following ``pattern`` is at ``t`` seconds, inside ``area``."""
    return _MOVES[pattern](area, random.Random(seed), t)


def along_route(route: list[Point], distance_m: float) -> tuple[Point, bool]:
    """The point ``distance_m`` metres along a road route, and whether the end is reached."""
    remaining = max(distance_m, 0.0)
    for a, b in zip(route, route[1:], strict=False):
        length = _metres(a, b)
        if remaining < length:
            s = remaining / length
            return (a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s), False
        remaining -= length
    return route[-1], True
