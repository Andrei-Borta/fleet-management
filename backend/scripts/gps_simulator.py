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
import os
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
    failed: int = 0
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
        sign_in: Callable[[], None] | None = None,
    ) -> None:
        self.client = client
        self.sign_in = sign_in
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
        approved = set()
        for transfer in self._get("transfers", params={"status": "approved"}):
            machine = transfer["equipment"]["id"]
            if transfer["transfer_date"] != today or transfer["id"] in self.done:
                continue
            approved.add(transfer["id"])
            if machine in self.drives:
                continue
            route = self._route(transfer["from_location"], transfer["to_location"])
            if route is None:
                print(f"transfer {transfer['id']}: a location has no coordinates, not driving it")
                continue
            self.drives[machine] = _Drive(
                transfer_id=transfer["id"],
                route=route,
                to_location_id=transfer["to_location"]["id"],
                started=self.clock(),
            )
        # A transfer cancelled or rejected meanwhile: the machine stays where it is.
        for machine, drive in list(self.drives.items()):
            if drive.transfer_id not in approved:
                del self.drives[machine]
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
            # One machine's error (a failed request, odd data) never stops the rest of the fleet.
            try:
                point = self._where(machine, elapsed, result)
                if point is None:
                    continue
                self._post(
                    f"equipment/{machine['id']}/positions", {"lng": point[0], "lat": point[1]}
                )
                result.moved += 1
            except Exception as error:  # noqa: BLE001 - reported, then the next machine moves
                result.failed += 1
                print(f"machine {machine['id']}: {error}", flush=True)
        return result

    def _where(self, machine: dict, elapsed: float, result: TickResult) -> Point | None:
        drive = self.drives.get(machine["id"])
        if drive is not None:
            distance = (self.clock() - drive.started) * self.speed * ROUTE_SPEED_MPS
            point, arrived = along_route(drive.route, distance)
            if not arrived:
                result.driving += 1
                return point
            del self.drives[machine["id"]]
            if self._complete(drive, result):
                machine["location_id"] = drive.to_location_id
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

    def _route(self, origin: dict, destination: dict) -> list[Point] | None:
        """The road route between two places; a straight line when there is none; None when either
        place has no coordinates."""
        route = ROUTES.get((origin["name"], destination["name"]))
        if route:
            return [tuple(p) for p in route]
        start, end = self.locations.get(origin["id"], {}), self.locations.get(destination["id"], {})
        if None in (start.get("lng"), start.get("lat"), end.get("lng"), end.get("lat")):
            return None
        return [(start["lng"], start["lat"]), (end["lng"], end["lat"])]

    def _complete(self, drive: _Drive, result: TickResult) -> bool:
        """Completes an arrived transfer; False if someone completed or cancelled it already."""
        response = self._send("POST", f"transfers/{drive.transfer_id}/complete")
        self.done.add(drive.transfer_id)
        if response.status_code == 409:
            return False
        response.raise_for_status()
        result.completed.append(drive.transfer_id)
        if self.locations.get(drive.to_location_id, {}).get("name") == DEPOT_NAME:
            self._assign_bays()
        return True

    def _send(self, method: str, path: str, **kwargs) -> httpx.Response:
        """One request; on 401 (the session expired after a long run) sign in again and retry."""
        send = self.client.get if method == "GET" else self.client.post
        response = send(path, **kwargs)
        if response.status_code == 401 and self.sign_in is not None:
            self.sign_in()
            response = send(path, **kwargs)
        return response

    def _get(self, path: str, params: dict | None = None) -> list[dict]:
        response = self._send("GET", path, params=params)
        response.raise_for_status()
        return response.json()

    def _post(self, path: str, body: dict) -> None:
        payload = {k: round(v, 6) for k, v in body.items()}
        self._send("POST", path, json=payload).raise_for_status()


def pause_after(interval: float, started: float, now: float) -> float:
    """How long to wait so ticks start every ``interval`` seconds, however long a tick took.

    A steady rhythm keeps the maps' glides continuous: they expect a fix every ``interval``.
    """
    return max(interval - (now - started), 0.0)


def resolve_password(flag: str | None) -> str:
    """The sign-in password: ``--password``, else ``SIMULATOR_PASSWORD``, else the seed's."""
    if flag:
        return flag
    if env := os.environ.get("SIMULATOR_PASSWORD"):
        return env
    from seed import DEMO_PASSWORD  # the demo accounts' password, kept in one place

    return DEMO_PASSWORD


def _sign_in(client: httpx.Client, password: str) -> None:
    """Signs the client in as the demo fleet manager (again, when the session expired)."""
    client.headers.pop("Authorization", None)
    response = client.post("auth/login", json={"email": DEMO_ACCOUNT, "password": password})
    response.raise_for_status()
    client.headers["Authorization"] = f"Bearer {response.json()['access_token']}"


def main() -> None:
    parser = argparse.ArgumentParser(description="Move the demo fleet through the app's API.")
    parser.add_argument("--api", default=DEFAULT_API, help="API base URL")
    parser.add_argument("--interval", type=float, default=5.0, help="seconds between ticks")
    parser.add_argument("--speed", type=float, default=1.0, help="speed multiplier")
    parser.add_argument(
        "--broken", nargs="*", default=["DEMO-BHL-01"], help="serials whose tracker is broken"
    )
    parser.add_argument("--once", action="store_true", help="run one tick and stop")
    parser.add_argument(
        "--password",
        help="password of fleet@demo.ro (default: $SIMULATOR_PASSWORD, else the seed's)",
    )
    args = parser.parse_args()
    password = resolve_password(args.password)

    client = httpx.Client(base_url=args.api, timeout=10.0)
    _sign_in(client, password)
    simulator = Simulator(
        client,
        broken=set(args.broken),
        speed=args.speed,
        sign_in=lambda: _sign_in(client, password),
    )
    try:
        while True:
            started = time.monotonic()
            try:
                result = simulator.tick()
                line = f"moved {result.moved}, offline {result.offline}, driving {result.driving}"
                if result.completed:
                    line += f", arrived {result.completed}"
                print(f"{datetime.now():%H:%M:%S}  {line}", flush=True)
            except Exception as error:  # noqa: BLE001 - the simulator runs unattended: never exit
                print(f"{datetime.now():%H:%M:%S}  API error, retrying: {error}", flush=True)
            if args.once:
                break
            time.sleep(pause_after(args.interval, started, time.monotonic()))
    except KeyboardInterrupt:
        print("stopped")


if __name__ == "__main__":
    main()
