"""Demo GPS simulator: makes the seeded fleet move, through the app's real API.

Run it from ``backend/`` while the backend is running, and leave it in the background:

    python -m scripts.gps_simulator
    python -m scripts.gps_simulator --speed 3 --broken DEMO-BHL-01 DEMO-CRA-05

Every tick (5 s) it reports a position for every working machine, the way a GPS tracker would
(``POST /equipment/{id}/positions``):

- machines on a site move in their type's pattern inside the site's work area;
- machines at the depot stay in their parking bays;
- defective and in-service machines stand still;
- a machine with an approved transfer dated today drives the real road route, and the
  simulator completes the transfer when it arrives;
- machines whose serial is in ``--broken`` never report, so the maps show them offline.

Retired machines have no tracker. Machines, locations and transfers are re-read every minute,
so a transfer approved while it runs sets off within a minute. Drives are kept in memory: a
restart starts a drive again from the origin.
"""

import argparse
import time
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import date, datetime

import httpx

from scripts.gps_patterns import (
    ROUTE_SPEED_MPS,
    Point,
    WorkArea,
    along_route,
    pattern_for,
    position_at,
)
from seed_geo import DEPOT_NAME, ROUTES, depot_bay

DEFAULT_API = "http://localhost:8000/api/v1"
DEMO_ACCOUNT = "fleet@demo.ro"
REFRESH_S = 60.0
_STANDING = {"defective", "in_service"}


@dataclass
class TickResult:
    moved: int = 0
    offline: int = 0
    driving: int = 0
    completed: list[int] = field(default_factory=list)


@dataclass
class _Drive:
    transfer_id: int
    route: list[Point]
    to_location_id: int
    started: float


class Simulator:
    """Holds the fleet as last read from the API and posts one fix per machine per tick."""

    def __init__(
        self,
        client: httpx.Client,
        *,
        broken: set[str],
        speed: float = 1.0,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self.client = client
        self.broken = broken
        self.speed = speed
        self.clock = clock
        self.started = clock()
        self.machines: list[dict] = []
        self.locations: dict[int, dict] = {}
        self.areas: dict[int, WorkArea] = {}
        self.bays: dict[int, Point] = {}
        self.depot_id: int | None = None
        self._bay_index: dict[int, int] = {}
        self.drives: dict[int, _Drive] = {}
        self.done: set[int] = set()
        self.refreshed_at: float | None = None

    def refresh(self) -> None:
        """Read machines, locations and today's approved transfers."""
        self.machines = self._get("equipment")
        self.locations = {loc["id"]: loc for loc in self._get("locations")}
        self.areas = {}
        for loc in self.locations.values():
            if loc.get("boundary"):
                self.areas[loc["id"]] = WorkArea([tuple(p) for p in loc["boundary"]])
            elif loc.get("lat") is not None and loc.get("lng") is not None:
                self.areas[loc["id"]] = WorkArea.from_point((loc["lng"], loc["lat"]))
        self._assign_bays()
        today = date.today().isoformat()
        for transfer in self._get("transfers", params={"status": "approved"}):
            machine = transfer["equipment"]["id"]
            if transfer["transfer_date"] != today or transfer["id"] in self.done:
                continue
            if machine not in self.drives:
                self.drives[machine] = _Drive(
                    transfer_id=transfer["id"],
                    route=self._route(transfer["from_location"], transfer["to_location"]),
                    to_location_id=transfer["to_location"]["id"],
                    started=self.clock(),
                )
        self.refreshed_at = self.clock()

    def tick(self) -> TickResult:
        """Post one position for every working machine; complete transfers that arrived."""
        if self.refreshed_at is None or self.clock() - self.refreshed_at >= REFRESH_S:
            self.refresh()
        result = TickResult()
        elapsed = (self.clock() - self.started) * self.speed
        for machine in self.machines:
            if machine["status"] == "retired":
                continue
            if machine["serial_no"] in self.broken:
                result.offline += 1
                continue
            point = self._where(machine, elapsed, result)
            if point is None:
                continue
            self._post(f"equipment/{machine['id']}/positions", {"lng": point[0], "lat": point[1]})
            result.moved += 1
        return result

    def _where(self, machine: dict, elapsed: float, result: TickResult) -> Point | None:
        drive = self.drives.get(machine["id"])
        if drive is not None:
            distance = (self.clock() - drive.started) * self.speed * ROUTE_SPEED_MPS
            point, arrived = along_route(drive.route, distance)
            if not arrived:
                result.driving += 1
                return point
            self._complete(drive, result)
            machine["location_id"] = drive.to_location_id
            del self.drives[machine["id"]]
        location_id = machine.get("location_id")
        if machine["id"] in self.bays and location_id == self.depot_id:
            return self.bays[machine["id"]]
        area = self.areas.get(location_id)
        if area is None:
            return None
        pattern = pattern_for(machine["type"])
        t = 0.0 if machine["status"] in _STANDING else elapsed
        return position_at(pattern, area, machine["id"], t)

    def _assign_bays(self) -> None:
        """Machines at the main depot keep their bay; newcomers take the lowest free one.

        The first assignment is in id order, the same order the seed parked them in.
        """
        depot = next((loc for loc in self.locations.values() if loc["name"] == DEPOT_NAME), None)
        self.depot_id = depot["id"] if depot else None
        parked = sorted(
            m["id"]
            for m in self.machines
            if depot and m.get("location_id") == depot["id"] and m["status"] != "retired"
        )
        kept = {m: i for m, i in self._bay_index.items() if m in parked}
        free = (i for i in range(len(parked) + len(kept)) if i not in kept.values())
        for machine_id in parked:
            if machine_id not in kept:
                kept[machine_id] = next(free)
        self._bay_index = kept
        self.bays = {machine_id: depot_bay(index) for machine_id, index in kept.items()}

    def _route(self, origin: dict, destination: dict) -> list[Point]:
        route = ROUTES.get((origin["name"], destination["name"]))
        if route:
            return [tuple(p) for p in route]
        start, end = self.locations.get(origin["id"], {}), self.locations.get(destination["id"], {})
        return [(start.get("lng") or 0.0, start.get("lat") or 0.0), (end["lng"], end["lat"])]

    def _complete(self, drive: _Drive, result: TickResult) -> None:
        response = self.client.post(f"transfers/{drive.transfer_id}/complete")
        if response.status_code == 409:  # someone completed it already
            self.done.add(drive.transfer_id)
            return
        response.raise_for_status()
        self.done.add(drive.transfer_id)
        result.completed.append(drive.transfer_id)

    def _get(self, path: str, params: dict | None = None) -> list[dict]:
        response = self.client.get(path, params=params)
        response.raise_for_status()
        return response.json()

    def _post(self, path: str, body: dict) -> None:
        self.client.post(path, json={k: round(v, 6) for k, v in body.items()}).raise_for_status()


def _sign_in(api: str) -> httpx.Client:
    from seed import DEMO_PASSWORD  # the demo accounts' password, kept in one place

    client = httpx.Client(base_url=api, timeout=10.0)
    response = client.post("auth/login", json={"email": DEMO_ACCOUNT, "password": DEMO_PASSWORD})
    response.raise_for_status()
    client.headers["Authorization"] = f"Bearer {response.json()['access_token']}"
    return client


def main() -> None:
    parser = argparse.ArgumentParser(description="Move the demo fleet through the app's API.")
    parser.add_argument("--api", default=DEFAULT_API, help="API base URL")
    parser.add_argument("--interval", type=float, default=5.0, help="seconds between ticks")
    parser.add_argument("--speed", type=float, default=1.0, help="speed multiplier")
    parser.add_argument(
        "--broken", nargs="*", default=["DEMO-BHL-01"], help="serials whose tracker is broken"
    )
    parser.add_argument("--once", action="store_true", help="run one tick and stop")
    args = parser.parse_args()

    simulator = Simulator(_sign_in(args.api), broken=set(args.broken), speed=args.speed)
    try:
        while True:
            try:
                result = simulator.tick()
                line = f"moved {result.moved}, offline {result.offline}, driving {result.driving}"
                if result.completed:
                    line += f", arrived {result.completed}"
                print(f"{datetime.now():%H:%M:%S}  {line}", flush=True)
            except httpx.HTTPError as error:
                print(f"{datetime.now():%H:%M:%S}  API error, retrying: {error}", flush=True)
            if args.once:
                break
            time.sleep(args.interval)
    except KeyboardInterrupt:
        print("stopped")


if __name__ == "__main__":
    main()
