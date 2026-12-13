"""Populate the database with realistic demo data.

Run from ``backend/``:

    python seed.py            # idempotent: does nothing if the demo data exists
    python seed.py --reset    # wipe all fleet data and every non-demo account; fresh demo set

The data is deterministic so every scene from ``docs/DEMO_SCRIPT.md`` can be
reproduced from an empty database. All dates below are written as of ``ANCHOR``
(the day before the demo) and shifted by the days between ``ANCHOR`` and the run
date, so bookings, repairs and service due dates keep the same meaning whenever
the seed runs.
"""

import argparse
import math
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal

from pwdlib import PasswordHash
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.core.db import SessionLocal
from app.core.deps import Role
from app.modules.equipment.models import Equipment, EquipmentStatus
from app.modules.logistics.models import (
    EquipmentPosition,
    Location,
    LocationKind,
    Transfer,
    TransferStatus,
)
from app.modules.maintenance.models import (
    Defect,
    DefectSeverity,
    DefectStatus,
    InterventionKind,
    InterventionPart,
    InterventionStatus,
    ServiceIntervention,
)
from app.modules.notifications.models import Notification
from app.modules.operations.models import Checklist, ChecklistItem, UsageLog
from app.modules.reservations.models import Reservation, ReservationStatus
from app.modules.sites.models import Site
from app.modules.users.models import User
from seed_geo import DEPOT_YARD, SITE_AREAS, depot_bay

SERIAL_PREFIX = "DEMO-"
# Password of the four demo accounts; the GPS simulator signs in with it too.
DEMO_PASSWORD = "DemoFleet123!"

# "Today" in the data below. Every date is moved by (run date - ANCHOR).
ANCHOR = date(2026, 11, 11)


def _dt(year: int, month: int, day: int, hour: int = 8) -> datetime:
    return datetime(year, month, day, hour, tzinfo=UTC)


# Machines that are not working on a site are kept here.
DEPOT = {
    "name": "Main depot",
    "address": "Bulevardul Theodor Pallady 50, Bucharest",
    "lat": Decimal("44.409500"),
    "lng": Decimal("26.201800"),
}

SITES = [
    {
        "name": "North Ring Road",
        "address": "Calea Bucuresti 120, Bucharest",
        "budget": Decimal("850000.00"),
        "start_date": date(2026, 9, 1),
        "end_date": date(2027, 6, 30),
    },
    {
        "name": "Dambovita Bridge",
        "address": "Splaiul Independentei 45, Bucharest",
        # Sized against the logged usage: about 90% used, so the demo shows a near-budget site.
        "budget": Decimal("29000.00"),
        "start_date": date(2026, 10, 1),
        "end_date": date(2027, 8, 31),
    },
    {
        "name": "Pipera Business Park",
        "address": "Bulevardul Pipera 1, Voluntari",
        # Below the logged usage, so the demo shows an over-budget site.
        "budget": Decimal("4000.00"),
        "start_date": date(2026, 11, 1),
        "end_date": date(2027, 3, 31),
    },
    {
        "name": "A1 Highway Section 4",
        "address": "A1 km 42, Giurgiu",
        "budget": Decimal("2300000.00"),
        "start_date": date(2026, 8, 15),
        "end_date": date(2027, 12, 31),
    },
]

# lat, lng of each site's location, for the fleet map.
SITE_COORDINATES = {
    "North Ring Road": (Decimal("44.507200"), Decimal("26.075400")),
    "Dambovita Bridge": (Decimal("44.431600"), Decimal("26.086900")),
    "Pipera Business Park": (Decimal("44.484200"), Decimal("26.118600")),
    "A1 Highway Section 4": (Decimal("43.903700"), Decimal("25.969900")),
}

# name, type, serial suffix, engine_hours, hourly_cost, interval_days, interval_hours,
# last_service_at, last_service_hours, status
EQUIPMENT = [
    (
        "CAT 320 Excavator",
        "excavator",
        "EXC-01",
        "1240.50",
        "185.00",
        180,
        "500.00",
        _dt(2026, 8, 15),
        "980.00",
        EquipmentStatus.AVAILABLE,
    ),
    (
        "Komatsu PC210 Excavator",
        "excavator",
        "EXC-02",
        "860.00",
        "175.00",
        180,
        "500.00",
        _dt(2026, 9, 1),
        "700.00",
        EquipmentStatus.AVAILABLE,
    ),
    (
        "Volvo EC220E Excavator",
        "excavator",
        "EXC-03",
        "2100.00",
        "190.00",
        180,
        "500.00",
        _dt(2026, 5, 20),
        "1600.00",
        EquipmentStatus.DEFECTIVE,
    ),
    (
        "JCB 220X Excavator",
        "excavator",
        "EXC-04",
        "320.00",
        "165.00",
        180,
        "500.00",
        _dt(2026, 10, 1),
        "100.00",
        EquipmentStatus.AVAILABLE,
    ),
    (
        "Hitachi ZX210 Excavator",
        "excavator",
        "EXC-05",
        "1500.00",
        "180.00",
        180,
        "500.00",
        _dt(2026, 7, 10),
        "1200.00",
        EquipmentStatus.AVAILABLE,
    ),
    (
        "Liebherr LTM 1050 Crane",
        "crane",
        "CRA-01",
        "980.00",
        "320.00",
        365,
        "750.00",
        _dt(2026, 3, 1),
        "500.00",
        EquipmentStatus.AVAILABLE,
    ),
    (
        "Tadano ATF 60 Crane",
        "crane",
        "CRA-02",
        "1420.00",
        "340.00",
        365,
        "750.00",
        _dt(2026, 2, 15),
        "900.00",
        EquipmentStatus.AVAILABLE,
    ),
    (
        "Grove GMK 3050 Crane",
        "crane",
        "CRA-03",
        "760.00",
        "310.00",
        365,
        "750.00",
        _dt(2026, 6, 1),
        "400.00",
        EquipmentStatus.AVAILABLE,
    ),
    (
        "Manitowoc 10000 Crane",
        "crane",
        "CRA-04",
        "1990.00",
        "360.00",
        365,
        "750.00",
        _dt(2025, 12, 1),
        "1400.00",
        EquipmentStatus.AVAILABLE,
    ),
    (
        "CAT 950M Loader",
        "loader",
        "LOA-01",
        "640.00",
        "145.00",
        180,
        "500.00",
        _dt(2026, 8, 1),
        "400.00",
        EquipmentStatus.AVAILABLE,
    ),
    (
        "Volvo L120H Loader",
        "loader",
        "LOA-02",
        "1100.00",
        "150.00",
        180,
        "500.00",
        _dt(2026, 6, 15),
        "800.00",
        EquipmentStatus.IN_SERVICE,
    ),
    (
        "Komatsu WA320 Loader",
        "loader",
        "LOA-03",
        "430.00",
        "140.00",
        180,
        "500.00",
        _dt(2026, 9, 20),
        "200.00",
        EquipmentStatus.AVAILABLE,
    ),
    (
        "JCB 437 Loader",
        "loader",
        "LOA-04",
        "890.00",
        "155.00",
        180,
        "500.00",
        _dt(2026, 7, 1),
        "600.00",
        EquipmentStatus.AVAILABLE,
    ),
    (
        "CAT D6 Bulldozer",
        "bulldozer",
        "BUL-01",
        "1750.00",
        "210.00",
        180,
        "600.00",
        # Serviced in September: it holds an approved booking, so it must not be overdue.
        _dt(2026, 9, 10),
        "1300.00",
        EquipmentStatus.AVAILABLE,
    ),
    (
        "Komatsu D65 Bulldozer",
        "bulldozer",
        "BUL-02",
        "1320.00",
        "205.00",
        180,
        "600.00",
        _dt(2026, 5, 25),
        "900.00",
        EquipmentStatus.AVAILABLE,
    ),
    (
        "CAT D8 Bulldozer",
        "bulldozer",
        "BUL-03",
        "2400.00",
        "240.00",
        180,
        "600.00",
        _dt(2026, 2, 1),
        "1800.00",
        EquipmentStatus.AVAILABLE,
    ),
    (
        "Liebherr PR 736 Bulldozer",
        "bulldozer",
        "BUL-04",
        "580.00",
        "220.00",
        180,
        "600.00",
        _dt(2026, 8, 20),
        "300.00",
        EquipmentStatus.AVAILABLE,
    ),
    (
        "Bomag BW 213 Compactor",
        "compactor",
        "COM-01",
        "380.00",
        "95.00",
        180,
        "400.00",
        _dt(2026, 9, 1),
        "200.00",
        EquipmentStatus.AVAILABLE,
    ),
    (
        "CAT CS56B Compactor",
        "compactor",
        "COM-02",
        "720.00",
        "100.00",
        180,
        "400.00",
        _dt(2026, 7, 15),
        "500.00",
        EquipmentStatus.AVAILABLE,
    ),
    (
        "Hamm H12i Compactor",
        "compactor",
        "COM-03",
        "1600.00",
        "105.00",
        180,
        "400.00",
        _dt(2025, 11, 1),
        "1200.00",
        EquipmentStatus.RETIRED,
    ),
    # On the sites for months (see SITE_CREWS): real models, matched to each site's work.
    *[
        (
            name,
            kind,
            suffix,
            hours,
            cost,
            180,
            "500.00",
            _dt(2026, 11, 1),
            last,
            EquipmentStatus.AVAILABLE,
        )
        for name, kind, suffix, hours, cost, last in (
            ("CAT 336 Excavator", "excavator", "EXC-06", "640.00", "210.00", "520.00"),
            ("Liebherr LTM 1090 Crane", "crane", "CRA-05", "910.00", "320.00", "800.00"),
            ("JCB 3CX Backhoe Loader", "backhoe", "BHL-01", "380.00", "95.00", "300.00"),
            ("Komatsu PC290 Excavator", "excavator", "EXC-07", "720.00", "190.00", "600.00"),
            ("Volvo L90H Loader", "loader", "LOA-05", "450.00", "140.00", "400.00"),
            ("Hyundai HX220 Excavator", "excavator", "EXC-08", "530.00", "170.00", "480.00"),
            ("Liebherr L550 Loader", "loader", "LOA-06", "610.00", "150.00", "560.00"),
            ("CAT 140 Motor Grader", "grader", "GRA-01", "830.00", "180.00", "760.00"),
            ("Bomag BW 177 Compactor", "compactor", "COM-04", "290.00", "90.00", "250.00"),
            ("Komatsu D61 Bulldozer", "bulldozer", "BUL-05", "970.00", "200.00", "900.00"),
        )
    ],
]

# Who works on each site for the whole winter: one long approved booking each.
SITE_CREWS = {
    "Dambovita Bridge": ["EXC-06", "CRA-05", "BHL-01"],
    "North Ring Road": ["EXC-07", "LOA-05"],
    "Pipera Business Park": ["EXC-08", "LOA-06"],
    "A1 Highway Section 4": ["GRA-01", "COM-04", "BUL-05"],
}

# This machine's tracker is broken: its last fix is three hours old, so maps show it offline.
BROKEN_TRACKER = "BHL-01"

# equipment suffix, site name, start, end, status
RESERVATIONS = [
    (
        "EXC-01",
        "North Ring Road",
        date(2026, 11, 10),
        date(2026, 11, 20),
        ReservationStatus.APPROVED,
    ),
    (
        "CRA-01",
        "Dambovita Bridge",
        date(2026, 11, 5),
        date(2026, 11, 12),
        ReservationStatus.APPROVED,
    ),
    (
        "LOA-01",
        "Pipera Business Park",
        date(2026, 11, 8),
        date(2026, 11, 15),
        ReservationStatus.APPROVED,
    ),
    (
        "BUL-01",
        "A1 Highway Section 4",
        date(2026, 11, 1),
        date(2026, 11, 14),
        ReservationStatus.APPROVED,
    ),
    (
        "EXC-02",
        "Dambovita Bridge",
        date(2026, 11, 18),
        date(2026, 11, 28),
        ReservationStatus.APPROVED,
    ),
    (
        # The completed CRA-02 repair is scheduled during this approved booking,
        # so its cost is attributed to Dambovita Bridge.
        "CRA-02",
        "Dambovita Bridge",
        date(2026, 10, 26),
        date(2026, 11, 2),
        ReservationStatus.APPROVED,
    ),
    (
        "LOA-03",
        "North Ring Road",
        date(2026, 11, 22),
        date(2026, 12, 2),
        ReservationStatus.APPROVED,
    ),
    (
        "BUL-02",
        "A1 Highway Section 4",
        date(2026, 11, 15),
        date(2026, 11, 30),
        ReservationStatus.APPROVED,
    ),
    (
        "COM-01",
        "A1 Highway Section 4",
        date(2026, 11, 10),
        date(2026, 11, 16),
        ReservationStatus.APPROVED,
    ),
    (
        "EXC-04",
        "Pipera Business Park",
        date(2026, 12, 1),
        date(2026, 12, 10),
        ReservationStatus.APPROVED,
    ),
    # Overlaps the approved EXC-01 booking: approving it would return a conflict.
    (
        "EXC-01",
        "North Ring Road",
        date(2026, 11, 18),
        date(2026, 11, 22),
        ReservationStatus.PENDING,
    ),
    (
        "CRA-02",
        "Dambovita Bridge",
        date(2026, 11, 22),
        date(2026, 11, 25),
        ReservationStatus.PENDING,
    ),
    (
        "LOA-04",
        "Pipera Business Park",
        date(2026, 12, 5),
        date(2026, 12, 12),
        ReservationStatus.PENDING,
    ),
    (
        "BUL-03",
        "A1 Highway Section 4",
        date(2026, 12, 1),
        date(2026, 12, 15),
        ReservationStatus.PENDING,
    ),
    (
        "COM-02",
        "North Ring Road",
        date(2026, 12, 10),
        date(2026, 12, 18),
        ReservationStatus.PENDING,
    ),
    *[
        (suffix, site_name, date(2026, 11, 2), date(2027, 3, 15), ReservationStatus.APPROVED)
        for site_name, crew in SITE_CREWS.items()
        for suffix in crew
    ],
    # Booked from tomorrow: today's transfer (below) drives it there.
    (
        "EXC-05",
        "North Ring Road",
        date(2026, 11, 12),
        date(2026, 12, 11),
        ReservationStatus.APPROVED,
    ),
]

# machine, from, to (a site name, or None for the main depot), transfer date, status, arrived at.
# Each one moves a machine to the site it is booked on, the day before the booking starts.
TRANSFERS = [
    # Already done: this is why EXC-01 is at North Ring Road today.
    (
        "EXC-01",
        None,
        "North Ring Road",
        date(2026, 11, 9),
        TransferStatus.COMPLETED,
        _dt(2026, 11, 9, 15),
    ),
    # Approved, so it shows on the calendar.
    ("EXC-02", None, "Dambovita Bridge", date(2026, 11, 17), TransferStatus.APPROVED, None),
    # Waiting for the fleet manager: the demo approves it.
    ("LOA-03", None, "North Ring Road", date(2026, 11, 21), TransferStatus.REQUESTED, None),
    # Approved for today: the GPS simulator drives it from the depot and completes it on arrival.
    ("EXC-05", None, "North Ring Road", ANCHOR, TransferStatus.APPROVED, None),
]

DEFECTS = [
    {
        "key": "excavator-leak",
        "equipment": "EXC-03",
        "description": "Hydraulic oil leak from the main boom cylinder",
        "severity": DefectSeverity.CRITICAL,
        "status": DefectStatus.OPEN,
        "reported_at": _dt(2026, 11, 9, 7),
        "resolved_at": None,
    },
    {
        "key": "loader-hose",
        "equipment": "LOA-02",
        "description": "Burst hydraulic hose on the lift circuit",
        "severity": DefectSeverity.MEDIUM,
        "status": DefectStatus.OPEN,
        "reported_at": _dt(2026, 11, 9, 9),
        "resolved_at": None,
    },
    {
        "key": "crane-hook",
        "equipment": "CRA-02",
        "description": "Worn safety latch on the main hook",
        "severity": DefectSeverity.LOW,
        "status": DefectStatus.RESOLVED,
        "reported_at": _dt(2026, 10, 28, 11),
        "resolved_at": _dt(2026, 11, 2, 16),
    },
]

# key, equipment, defect key, description, kind, scheduled_date, status, started, completed,
# labor_hours, labor_rate
INTERVENTIONS = [
    (
        "loader-repair",
        "LOA-02",
        "loader-hose",
        "Replace the lift circuit hydraulic hose",
        InterventionKind.REPAIR,
        date(2026, 11, 9),
        InterventionStatus.IN_PROGRESS,
        _dt(2026, 11, 9, 10),
        None,
        "3.50",
        "120.00",
    ),
    (
        "crane-repair",
        "CRA-02",
        "crane-hook",
        "Replace the crane hook safety latch",
        InterventionKind.REPAIR,
        date(2026, 10, 30),
        InterventionStatus.DONE,
        _dt(2026, 10, 30, 9),
        _dt(2026, 11, 2, 16),
        "4.00",
        "130.00",
    ),
    (
        "excavator-revision",
        "EXC-01",
        None,
        "Scheduled 500-hour revision",
        InterventionKind.REVISION,
        date(2026, 11, 25),
        InterventionStatus.PLANNED,
        _dt(2026, 11, 25, 8),
        None,
        "0.00",
        "140.00",
    ),
]

# Daily hours and fuel on the approved bookings that already started, up to yesterday.
# equipment suffix, site name, first day, last day, hours per day, litres per hour.
# Sundays are skipped. Totals stay below the engine hours logged since the last service.
USAGE = [
    ("CRA-02", "Dambovita Bridge", date(2026, 10, 26), date(2026, 10, 29), "6.00", "11.0"),
    ("BUL-01", "A1 Highway Section 4", date(2026, 11, 2), date(2026, 11, 10), "7.50", "22.0"),
    ("CRA-01", "Dambovita Bridge", date(2026, 11, 5), date(2026, 11, 10), "6.50", "12.0"),
    ("LOA-01", "Pipera Business Park", date(2026, 11, 9), date(2026, 11, 10), "8.00", "13.0"),
    ("EXC-01", "North Ring Road", date(2026, 11, 10), date(2026, 11, 10), "7.00", "15.0"),
    ("COM-01", "A1 Highway Section 4", date(2026, 11, 10), date(2026, 11, 10), "6.00", "8.0"),
]

PARTS = [
    ("loader-repair", 'Hydraulic hose 3/4"', 1, "450.00"),
    ("loader-repair", "Hydraulic fittings", 2, "35.00"),
    ("crane-repair", "Hook latch kit", 1, "280.00"),
    ("crane-repair", "Safety pin", 1, "45.00"),
]


def _clear(session: Session) -> None:
    """Delete every fleet row in foreign-key-safe order."""
    for model in (
        Notification,
        ChecklistItem,
        Checklist,
        UsageLog,
        EquipmentPosition,
        InterventionPart,
        ServiceIntervention,
        Defect,
        Reservation,
        Transfer,
        Equipment,
        Location,
        Site,
    ):
        session.execute(delete(model))
    session.flush()


def _reset_accounts(session: Session, accounts: tuple[tuple[str, str, Role], ...]) -> None:
    """Leave exactly the demo accounts, as seeded: delete every other account (tests leave theirs
    behind, and the API cannot delete users) and restore each demo account's name, role, active
    flag and password, which tests may have changed."""
    emails = [email for email, _, _ in accounts]
    session.execute(delete(User).where(User.email.not_in(emails)))
    password_hash = PasswordHash.recommended().hash(DEMO_PASSWORD)
    existing = {u.email: u for u in session.scalars(select(User).where(User.email.in_(emails)))}
    for email, name, role in accounts:
        user = existing.get(email) or User(email=email)
        user.full_name, user.role, user.is_active = name, role, True
        user.password_hash = password_hash
        session.add(user)
    session.flush()


def _usage_days(first: date, last: date) -> list[date]:
    days = (first + timedelta(days=n) for n in range((last - first).days + 1))
    return [day for day in days if day.weekday() != 6]


def _location_of(suffix: str) -> str | None:
    """The site a machine works on as of ANCHOR, or None if it is at the depot.

    Seeded only to start consistent: later, machines move only through transfers.
    """
    for booked, site_name, start, end, status in RESERVATIONS:
        if booked == suffix and status == ReservationStatus.APPROVED and start <= ANCHOR <= end:
            return site_name
    return None


def _already_seeded(session: Session) -> bool:
    return (
        session.scalar(
            select(Equipment.id).where(Equipment.serial_no.like(f"{SERIAL_PREFIX}%")).limit(1)
        )
        is not None
    )


def seed(
    session: Session,
    *,
    reset: bool = False,
    today: date | None = None,
    now: datetime | None = None,
) -> dict[str, int]:
    """Insert the demo dataset. Returns the number of rows written per entity.

    ``today`` defaults to the current date; every seeded date moves with it (see ``ANCHOR``).
    """
    offset = (today or date.today()) - ANCHOR

    def day(value: date) -> date:
        return value + offset

    def moment(value: datetime | None) -> datetime | None:
        return None if value is None else value + offset

    accounts = (
        ("fleet@demo.ro", "Fleet Manager", Role.FLEET_MANAGER),
        ("site@demo.ro", "Site Manager", Role.SITE_MANAGER),
        ("mechanic@demo.ro", "Mechanic", Role.MECHANIC),
        ("operator@demo.ro", "Operator", Role.OPERATOR),
    )
    if reset:
        _clear(session)
        _reset_accounts(session, accounts)
    else:
        existing = set(
            session.scalars(select(User.email).where(User.email.in_([a[0] for a in accounts])))
        )
        missing = [account for account in accounts if account[0] not in existing]
        if missing:
            password_hash = PasswordHash.recommended().hash(DEMO_PASSWORD)
            session.add_all(
                User(email=email, full_name=name, role=role, password_hash=password_hash)
                for email, name, role in missing
            )
        if _already_seeded(session):
            if missing:
                session.commit()
            return {}

    sites = {
        data["name"]: Site(
            **{**data, "start_date": day(data["start_date"]), "end_date": day(data["end_date"])}
        )
        for data in SITES
    }
    session.add_all(sites.values())
    session.flush()

    depot = Location(kind=LocationKind.DEPOT, boundary=DEPOT_YARD, **DEPOT)
    for site_name, site in sites.items():
        lat, lng = SITE_COORDINATES[site_name]
        site.location = Location(
            name=site.name,
            kind=LocationKind.SITE,
            address=site.address,
            lat=lat,
            lng=lng,
            boundary=SITE_AREAS[site_name],
        )
    session.add(depot)
    session.flush()

    equipment: dict[str, Equipment] = {}
    for (
        name,
        equipment_type,
        suffix,
        engine_hours,
        hourly_cost,
        interval_days,
        interval_hours,
        last_service_at,
        last_service_hours,
        status,
    ) in EQUIPMENT:
        serial_no = f"{SERIAL_PREFIX}{suffix}"
        equipment[suffix] = Equipment(
            name=name,
            type=equipment_type,
            serial_no=serial_no,
            status=status,
            engine_hours=Decimal(engine_hours),
            hourly_cost=Decimal(hourly_cost),
            service_interval_days=interval_days,
            service_interval_hours=Decimal(interval_hours),
            last_service_at=moment(last_service_at),
            last_service_hours=Decimal(last_service_hours),
            location=(sites[site_name].location if (site_name := _location_of(suffix)) else depot),
        )
    session.add_all(equipment.values())
    session.flush()

    reservations = [
        Reservation(
            equipment_id=equipment[suffix].id,
            site_id=sites[site_name].id,
            start_date=day(start),
            end_date=day(end),
            status=status,
            requested_by_role="site_manager",
        )
        for suffix, site_name, start, end, status in RESERVATIONS
    ]
    session.add_all(reservations)

    site_manager = session.scalars(select(User).where(User.email == "site@demo.ro")).one()

    def place(site_name: str | None) -> Location:
        return depot if site_name is None else sites[site_name].location

    transfers = [
        Transfer(
            equipment_id=equipment[suffix].id,
            from_location=place(origin),
            to_location=place(destination),
            transfer_date=day(transfer_date),
            status=status,
            requested_by_id=site_manager.id,
            requested_by_role=site_manager.role.value,
            completed_at=moment(arrived),
        )
        for suffix, origin, destination, transfer_date, status, arrived in TRANSFERS
    ]
    session.add_all(transfers)

    defects: dict[str, Defect] = {}
    for data in DEFECTS:
        defect = Defect(
            equipment_id=equipment[data["equipment"]].id,
            description=data["description"],
            severity=data["severity"],
            status=data["status"],
            reported_at=moment(data["reported_at"]),
            resolved_at=moment(data["resolved_at"]),
        )
        defects[data["key"]] = defect
    session.add_all(defects.values())
    session.flush()

    interventions: dict[str, ServiceIntervention] = {}
    for (
        key,
        equipment_suffix,
        defect_key,
        description,
        kind,
        scheduled_date,
        status,
        started_at,
        completed_at,
        labor_hours,
        labor_rate,
    ) in INTERVENTIONS:
        intervention = ServiceIntervention(
            equipment_id=equipment[equipment_suffix].id,
            defect_id=defects[defect_key].id if defect_key else None,
            description=description,
            kind=kind,
            scheduled_date=day(scheduled_date),
            status=status,
            started_at=None if status == InterventionStatus.PLANNED else moment(started_at),
            completed_at=moment(completed_at),
            labor_hours=Decimal(labor_hours),
            labor_rate=Decimal(labor_rate),
        )
        interventions[key] = intervention
    session.add_all(interventions.values())
    session.flush()

    parts = [
        InterventionPart(
            intervention_id=interventions[key].id,
            name=name,
            qty=qty,
            unit_cost=Decimal(unit_cost),
        )
        for key, name, qty, unit_cost in PARTS
    ]
    session.add_all(parts)

    usage = [
        UsageLog(
            equipment_id=equipment[suffix].id,
            site_id=sites[site_name].id,
            date=day(worked),
            hours=Decimal(hours),
            fuel_liters=Decimal(hours) * Decimal(litres_per_hour),
        )
        for suffix, site_name, first, last, hours, litres_per_hour in USAGE
        for worked in _usage_days(first, last)
    ]
    session.add_all(usage)

    positions = _positions(equipment, now or datetime.now(UTC))
    session.add_all(positions)
    session.commit()

    return {
        "sites": len(sites),
        "locations": len(sites) + 1,
        "equipment": len(equipment),
        "reservations": len(reservations),
        "transfers": len(transfers),
        "defects": len(defects),
        "interventions": len(interventions),
        "parts": len(parts),
        "usage_logs": len(usage),
        "equipment_positions": len(positions),
    }


# Where a site's machines start, in metres (east, north) from the site's point: all within 30 m,
# inside every work area (the narrowest is 70 m wide, centred on the point).
_SITE_SPOTS = [(0, 0), (25, 10), (-25, -10), (10, -25), (-10, 25)]


def _offset(lng: Decimal, lat: Decimal, east_m: float, north_m: float) -> tuple[Decimal, Decimal]:
    metres_per_lat = 111_320.0
    metres_per_lng = metres_per_lat * math.cos(math.radians(float(lat)))
    return (
        (lng + Decimal(str(round(east_m / metres_per_lng, 6)))).quantize(Decimal("0.000001")),
        (lat + Decimal(str(round(north_m / metres_per_lat, 6)))).quantize(Decimal("0.000001")),
    )


def _positions(equipment: dict[str, Equipment], now: datetime) -> list[EquipmentPosition]:
    """Three recent fixes per working machine, the last one now; parked machines sit in depot bays.

    The broken tracker's fixes stop three hours ago. Retired machines have no tracker.
    """
    positions: list[EquipmentPosition] = []
    bays = 0
    per_site: dict[str, int] = {}
    for suffix, item in equipment.items():
        if item.status == EquipmentStatus.RETIRED:
            continue
        site_name = _location_of(suffix)
        if site_name is None:
            bay_lng, bay_lat = depot_bay(bays)
            bays += 1
            lng, lat = Decimal(str(round(bay_lng, 6))), Decimal(str(round(bay_lat, 6)))
        else:
            spot = per_site.get(site_name, 0)
            per_site[site_name] = spot + 1
            site_lat, site_lng = SITE_COORDINATES[site_name]
            lng, lat = _offset(site_lng, site_lat, *_SITE_SPOTS[spot % len(_SITE_SPOTS)])
        last = now - timedelta(hours=3) if suffix == BROKEN_TRACKER else now
        for minutes_ago, drift_m in ((10, 2.0), (5, 1.0), (0, 0.0)):
            fix_lng, fix_lat = _offset(lng, lat, drift_m, drift_m) if drift_m else (lng, lat)
            positions.append(
                EquipmentPosition(
                    equipment_id=item.id,
                    lat=fix_lat,
                    lng=fix_lng,
                    recorded_at=last - timedelta(minutes=minutes_ago),
                )
            )
    return positions


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--reset",
        action="store_true",
        help="delete all fleet data before inserting the demo dataset",
    )
    args = parser.parse_args()

    with SessionLocal() as session:
        counts = seed(session, reset=args.reset)

    if not counts:
        print("Seed: demo data already present, nothing to do. Use --reset to start over.")
        return
    summary = ", ".join(f"{name}={count}" for name, count in counts.items())
    print(f"Seed: inserted {summary}.")


if __name__ == "__main__":
    main()
