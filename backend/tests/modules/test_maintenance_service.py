"""Service coverage for auto-blocking and the service-due rule."""

from datetime import UTC, date, datetime, timedelta
from decimal import Decimal

import pytest
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.deps import Role
from app.core.errors import InvalidDataError, NotFoundError
from app.modules.equipment import service as equipment_service
from app.modules.equipment.models import Equipment, EquipmentStatus
from app.modules.equipment.schemas import EquipmentCreate
from app.modules.maintenance import service
from app.modules.maintenance.models import (
    Defect,
    DefectSeverity,
    DefectStatus,
    InterventionKind,
    InterventionStatus,
    ServiceIntervention,
)
from app.modules.maintenance.schemas import DefectCreate, InterventionUpdate
from app.modules.notifications.models import Notification
from app.modules.reservations.models import Reservation, ReservationStatus
from app.modules.sites.models import Site

TYPE = "maint-test-excavator"
TODAY = date(2026, 11, 10)


def make_equipment(db: Session, serial_no: str, **overrides: object) -> Equipment:
    values: dict[str, object] = {
        "name": "Excavator",
        "type": TYPE,
        "serial_no": serial_no,
        "hourly_cost": Decimal("75.50"),
    }
    values.update(overrides)
    return equipment_service.create_equipment(db, EquipmentCreate(**values))


def bare(**overrides: object) -> Equipment:
    """An unsaved equipment object for the pure due-date functions."""
    values: dict[str, object] = {"engine_hours": Decimal(0)}
    values.update(overrides)
    return Equipment(**values)


def add_defect(
    db: Session,
    equipment_id: int,
    severity: DefectSeverity,
    status: DefectStatus = DefectStatus.OPEN,
) -> None:
    db.add(Defect(equipment_id=equipment_id, description="x", severity=severity, status=status))
    db.flush()


def add_intervention(
    db: Session,
    equipment_id: int,
    status: InterventionStatus,
    kind: InterventionKind = InterventionKind.REPAIR,
) -> ServiceIntervention:
    item = ServiceIntervention(
        equipment_id=equipment_id,
        description="x",
        kind=kind,
        scheduled_date=TODAY,
        status=status,
    )
    db.add(item)
    db.flush()
    return item


def make_site(db: Session) -> Site:
    site = Site(
        name="Test site",
        address="Main Street",
        budget=Decimal(10000),
        start_date=date(2026, 1, 1),
        end_date=date(2027, 12, 31),
    )
    db.add(site)
    db.flush()
    return site


def add_reservation(
    db: Session,
    equipment_id: int,
    site_id: int,
    start_date: date,
    end_date: date,
    status: ReservationStatus = ReservationStatus.APPROVED,
) -> Reservation:
    reservation = Reservation(
        equipment_id=equipment_id,
        site_id=site_id,
        start_date=start_date,
        end_date=end_date,
        status=status,
        requested_by_role="site_manager",
    )
    db.add(reservation)
    db.flush()
    return reservation


# --- recompute_status ---------------------------------------------------------------------


def test_recompute_without_problems_is_available(db: Session) -> None:
    equipment = make_equipment(db, "mt-001")
    assert service.recompute_status(db, equipment.id).status == EquipmentStatus.AVAILABLE


def test_recompute_open_critical_defect_is_defective(db: Session) -> None:
    equipment = make_equipment(db, "mt-002")
    add_defect(db, equipment.id, DefectSeverity.CRITICAL)
    assert service.recompute_status(db, equipment.id).status == EquipmentStatus.DEFECTIVE


@pytest.mark.parametrize("severity", [DefectSeverity.LOW, DefectSeverity.MEDIUM])
def test_recompute_minor_defect_does_not_block(db: Session, severity: DefectSeverity) -> None:
    equipment = make_equipment(db, f"mt-003-{severity.value}")
    add_defect(db, equipment.id, severity)
    assert service.recompute_status(db, equipment.id).status == EquipmentStatus.AVAILABLE


def test_recompute_resolved_critical_defect_frees_equipment(db: Session) -> None:
    equipment = make_equipment(db, "mt-004")
    add_defect(db, equipment.id, DefectSeverity.CRITICAL)
    service.recompute_status(db, equipment.id)
    db.query(Defect).filter_by(equipment_id=equipment.id).update({"status": DefectStatus.RESOLVED})
    assert service.recompute_status(db, equipment.id).status == EquipmentStatus.AVAILABLE


def test_recompute_intervention_in_progress_is_in_service(db: Session) -> None:
    equipment = make_equipment(db, "mt-005")
    add_intervention(db, equipment.id, InterventionStatus.IN_PROGRESS)
    assert service.recompute_status(db, equipment.id).status == EquipmentStatus.IN_SERVICE


def test_recompute_in_service_wins_over_defective(db: Session) -> None:
    equipment = make_equipment(db, "mt-006")
    add_defect(db, equipment.id, DefectSeverity.CRITICAL)
    add_intervention(db, equipment.id, InterventionStatus.IN_PROGRESS)
    assert service.recompute_status(db, equipment.id).status == EquipmentStatus.IN_SERVICE


@pytest.mark.parametrize("status", [InterventionStatus.PLANNED, InterventionStatus.DONE])
def test_recompute_planned_or_done_intervention_does_not_block(
    db: Session, status: InterventionStatus
) -> None:
    equipment = make_equipment(db, f"mt-007-{status.value}")
    add_intervention(db, equipment.id, status)
    assert service.recompute_status(db, equipment.id).status == EquipmentStatus.AVAILABLE


def test_recompute_leaves_retired_equipment_alone(db: Session) -> None:
    equipment = make_equipment(db, "mt-008", status=EquipmentStatus.RETIRED)
    add_defect(db, equipment.id, DefectSeverity.CRITICAL)
    assert service.recompute_status(db, equipment.id).status == EquipmentStatus.RETIRED


def test_recompute_never_stores_reserved(db: Session) -> None:
    equipment = make_equipment(db, "mt-009")
    equipment.status = EquipmentStatus.RESERVED
    db.flush()
    assert service.recompute_status(db, equipment.id).status == EquipmentStatus.AVAILABLE


def test_recompute_unknown_equipment_raises(db: Session) -> None:
    with pytest.raises(NotFoundError):
        service.recompute_status(db, 999_999_999)


# --- is_service_due -----------------------------------------------------------------------


def test_due_by_days_at_the_interval() -> None:
    last = datetime(2026, 10, 11, tzinfo=UTC)  # exactly 30 days before TODAY
    equipment = bare(service_interval_days=30, last_service_at=last)
    assert service.is_service_due(equipment, TODAY) is True
    assert service.is_service_due(equipment, date(2026, 11, 9)) is False


def test_due_by_hours_at_the_interval() -> None:
    equipment = bare(
        service_interval_hours=Decimal(250),
        last_service_hours=Decimal(1000),
        engine_hours=Decimal(1250),
    )
    assert service.is_service_due(equipment, TODAY) is True
    equipment.engine_hours = Decimal("1249.99")
    assert service.is_service_due(equipment, TODAY) is False


def test_due_when_only_one_criterion_is_reached() -> None:
    equipment = bare(
        service_interval_days=30,
        last_service_at=datetime(2026, 11, 1, tzinfo=UTC),
        service_interval_hours=Decimal(100),
        last_service_hours=Decimal(0),
        engine_hours=Decimal(150),
    )
    assert service.is_service_due(equipment, TODAY) is True


def test_not_due_without_intervals() -> None:
    assert service.is_service_due(bare(), TODAY) is False


def test_not_due_without_a_baseline() -> None:
    equipment = bare(service_interval_days=30, service_interval_hours=Decimal(100))
    assert service.is_service_due(equipment, TODAY) is False


def test_until_due_helpers() -> None:
    equipment = bare(
        service_interval_days=30,
        last_service_at=datetime(2026, 10, 1, tzinfo=UTC),
        service_interval_hours=Decimal(100),
        last_service_hours=Decimal(10),
        engine_hours=Decimal(60),
    )
    assert service.days_until_due(equipment, TODAY) == -10
    assert service.hours_until_due(equipment) == Decimal(50)


# --- list_due_equipment -------------------------------------------------------------------


def test_list_due_equipment(db: Session) -> None:
    overdue = make_equipment(
        db,
        "mt-020",
        service_interval_days=30,
        last_service_at=datetime(2026, 10, 1, tzinfo=UTC),
    )
    hours_due = make_equipment(
        db,
        "mt-021",
        service_interval_hours=Decimal(100),
        last_service_hours=Decimal(0),
        engine_hours=Decimal(120),
    )
    soon = make_equipment(
        db,
        "mt-022",
        service_interval_days=30,
        last_service_at=datetime(2026, 10, 14, tzinfo=UTC),
    )
    far = make_equipment(
        db,
        "mt-023",
        service_interval_days=30,
        last_service_at=datetime(2026, 11, 1, tzinfo=UTC),
    )
    retired = make_equipment(
        db,
        "mt-024",
        status=EquipmentStatus.RETIRED,
        service_interval_days=30,
        last_service_at=datetime(2026, 10, 1, tzinfo=UTC),
    )
    untracked = make_equipment(db, "mt-025")
    mine = {overdue.id, hours_due.id, soon.id, far.id, retired.id, untracked.id}

    rows = [
        row
        for row in service.list_due_equipment(
            db, within_days=7, within_hours=Decimal(10), today=TODAY
        )
        if row.equipment_id in mine
    ]

    assert [row.equipment_id for row in rows] == [overdue.id, hours_due.id, soon.id]
    assert [row.overdue for row in rows] == [True, True, False]
    assert rows[0].days_until_due == -10
    assert rows[1].hours_until_due == Decimal(-20)
    assert rows[2].days_until_due == 3
    # Listing due equipment also plans revisions automatically for due machines.
    assert (
        len(
            db.scalars(
                select(ServiceIntervention).where(
                    ServiceIntervention.equipment_id.in_([overdue.id, hours_due.id, soon.id]),
                    ServiceIntervention.kind == InterventionKind.REVISION,
                    ServiceIntervention.status == InterventionStatus.PLANNED,
                )
            ).all()
        )
        == 3
    )


def test_list_due_rejects_negative_windows(db: Session) -> None:
    with pytest.raises(InvalidDataError):
        service.list_due_equipment(db, within_days=-1)
    with pytest.raises(InvalidDataError):
        service.list_due_equipment(db, within_hours=Decimal(-1))


# --- plan_due_revisions -------------------------------------------------------------------


def test_plan_due_revisions_schedules_by_days_hours_and_overdue(db: Session) -> None:
    due_soon = make_equipment(
        db,
        "plan-soon",
        service_interval_days=30,
        last_service_at=datetime(2026, 10, 16, tzinfo=UTC),  # 5 days left
    )
    due_by_hours = make_equipment(
        db,
        "plan-hours",
        service_interval_days=180,
        last_service_at=datetime(2026, 11, 1, tzinfo=UTC),
        service_interval_hours=Decimal(500),
        last_service_hours=Decimal(100),
        engine_hours=Decimal(560),  # 40 hours left
    )
    overdue = make_equipment(
        db,
        "plan-overdue",
        service_interval_days=30,
        last_service_at=datetime(2026, 10, 1, tzinfo=UTC),
    )
    not_due = make_equipment(
        db,
        "plan-ok",
        service_interval_days=30,
        last_service_at=datetime(2026, 11, 1, tzinfo=UTC),
        service_interval_hours=Decimal(500),
        last_service_hours=Decimal(100),
        engine_hours=Decimal(540),  # 60 hours left
    )
    untracked = make_equipment(db, "plan-untracked")
    mine = {due_soon.id, due_by_hours.id, overdue.id, not_due.id, untracked.id}

    created = [i for i in service.plan_due_revisions(db, TODAY) if i.equipment_id in mine]
    by_eq = {item.equipment_id: item for item in created}

    assert set(by_eq) == {due_soon.id, due_by_hours.id, overdue.id}
    assert by_eq[due_soon.id].scheduled_date == TODAY + timedelta(days=5)
    assert by_eq[due_by_hours.id].scheduled_date == TODAY
    assert by_eq[overdue.id].scheduled_date == TODAY
    for item in created:
        assert item.kind == InterventionKind.REVISION
        assert item.status == InterventionStatus.PLANNED
        assert item.auto_planned is True
        assert item.description == service.AUTO_REVISION_DESCRIPTION
    assert not_due.id not in by_eq
    assert untracked.id not in by_eq


def test_plan_due_revisions_is_idempotent_and_skips_retired_or_open_revisions(
    db: Session,
) -> None:
    due = make_equipment(
        db,
        "plan-idem",
        service_interval_days=30,
        last_service_at=datetime(2026, 10, 15, tzinfo=UTC),
    )
    retired = make_equipment(
        db,
        "plan-ret",
        status=EquipmentStatus.RETIRED,
        service_interval_days=30,
        last_service_at=datetime(2026, 10, 1, tzinfo=UTC),
    )
    has_planned = make_equipment(
        db,
        "plan-existing-planned",
        service_interval_days=30,
        last_service_at=datetime(2026, 10, 1, tzinfo=UTC),
    )
    has_in_progress = make_equipment(
        db,
        "plan-existing-progress",
        service_interval_days=30,
        last_service_at=datetime(2026, 10, 1, tzinfo=UTC),
    )
    has_repair_only = make_equipment(
        db,
        "plan-repair-only",
        service_interval_days=30,
        last_service_at=datetime(2026, 10, 1, tzinfo=UTC),
    )
    mine = {due.id, retired.id, has_planned.id, has_in_progress.id, has_repair_only.id}

    add_intervention(db, has_planned.id, InterventionStatus.PLANNED, InterventionKind.REVISION)
    add_intervention(
        db, has_in_progress.id, InterventionStatus.IN_PROGRESS, InterventionKind.REVISION
    )
    add_intervention(
        db, has_repair_only.id, InterventionStatus.IN_PROGRESS, InterventionKind.REPAIR
    )

    first = [i for i in service.plan_due_revisions(db, TODAY) if i.equipment_id in mine]
    assert {item.equipment_id for item in first} == {due.id, has_repair_only.id}

    # Running a second time must create nothing new.
    assert service.plan_due_revisions(db, TODAY) == []


def test_plan_due_revisions_booking_aware_date(db: Session) -> None:
    site = make_site(db)
    # Due in 3 days (Nov 13). Approved bookings cover Nov 12..15 and back-to-back Nov 16..18.
    due_soon = make_equipment(
        db,
        "plan-booked-soon",
        service_interval_days=30,
        last_service_at=datetime(2026, 10, 14, tzinfo=UTC),
    )
    add_reservation(db, due_soon.id, site.id, date(2026, 11, 12), date(2026, 11, 15))
    add_reservation(db, due_soon.id, site.id, date(2026, 11, 16), date(2026, 11, 18))

    # A pending booking on TODAY does not shift the date; an approved one does.
    pending_only = make_equipment(
        db,
        "plan-pending",
        service_interval_days=30,
        last_service_at=datetime(2026, 10, 1, tzinfo=UTC),
    )
    add_reservation(
        db,
        pending_only.id,
        site.id,
        TODAY,
        TODAY + timedelta(days=4),
        status=ReservationStatus.PENDING,
    )

    # Edge: approved reservation up to date.max stops safely without OverflowError.
    edge_max = make_equipment(
        db,
        "plan-max-date",
        service_interval_days=30,
        last_service_at=datetime(2026, 10, 1, tzinfo=UTC),
    )
    add_reservation(db, edge_max.id, site.id, TODAY, date.max)
    mine = {due_soon.id, pending_only.id, edge_max.id}

    created = {
        item.equipment_id: item
        for item in service.plan_due_revisions(db, TODAY)
        if item.equipment_id in mine
    }

    assert created[due_soon.id].scheduled_date == date(2026, 11, 19)
    assert created[pending_only.id].scheduled_date == TODAY
    assert created[edge_max.id].scheduled_date == TODAY


def auto_revision_notes(db: Session, machine_id: int, role: Role) -> list[Notification]:
    return list(
        db.scalars(
            select(Notification).where(
                Notification.role == role,
                Notification.key.like(f"auto-revision:{machine_id}:%"),
            )
        ).all()
    )


def test_plan_due_revisions_notifies_mechanic_and_fleet_manager_per_cycle(db: Session) -> None:
    machine = make_equipment(
        db,
        "plan-notify",
        name="Cat 320",
        service_interval_days=30,
        last_service_at=datetime(2026, 10, 1, tzinfo=UTC),
    )

    planned = service.plan_due_revisions(db, TODAY)
    intervention = next(item for item in planned if item.equipment_id == machine.id)

    for role in (Role.MECHANIC, Role.FLEET_MANAGER):
        notes = auto_revision_notes(db, machine.id, role)
        assert len(notes) == 1
        assert notes[0].title == "Revision planned: Cat 320"
        assert notes[0].body == "Scheduled for 10 Nov 2026."
        assert notes[0].link == "/maintenance"
        assert notes[0].key == f"auto-revision:{machine.id}:2026-10-01:None"

    for other_role in (Role.SITE_MANAGER, Role.OPERATOR):
        assert auto_revision_notes(db, machine.id, other_role) == []

    # Completing this revision advances the service cycle; next due cycle plans & notifies again.
    service.update_intervention(db, intervention.id, InterventionUpdate(status="in_progress"))
    service.update_intervention(db, intervention.id, InterventionUpdate(status="done"))
    assert service.plan_due_revisions(db, TODAY) == []

    later = date.today() + timedelta(days=30)
    next_plan = [i for i in service.plan_due_revisions(db, later) if i.equipment_id == machine.id]
    assert len(next_plan) == 1
    for role in (Role.MECHANIC, Role.FLEET_MANAGER):
        assert len(auto_revision_notes(db, machine.id, role)) == 2


# --- defect reporting ---------------------------------------------------------------------


def report(db: Session, equipment_id: int, severity: DefectSeverity, text: str = "Leaking hose"):
    return service.report_defect(
        db, DefectCreate(equipment_id=equipment_id, description=text, severity=severity)
    )


@pytest.mark.parametrize("severity", [DefectSeverity.LOW, DefectSeverity.MEDIUM])
def test_minor_defect_is_recorded_without_blocking(db: Session, severity: DefectSeverity) -> None:
    equipment = make_equipment(db, f"mnt-minor-{severity.value}")
    defect = report(db, equipment.id, severity)
    assert defect.id is not None
    assert defect.equipment_id == equipment.id
    assert defect.severity == severity
    assert defect.status == DefectStatus.OPEN
    assert defect.reported_at is not None
    assert defect.resolved_at is None
    db.refresh(equipment)
    assert equipment.status == EquipmentStatus.AVAILABLE


def test_minor_defect_leaves_an_open_critical_defect_blocking(db: Session) -> None:
    equipment = make_equipment(db, "mnt-minor-keeps-critical")
    add_defect(db, equipment.id, DefectSeverity.CRITICAL)
    service.recompute_status(db, equipment.id)
    report(db, equipment.id, DefectSeverity.LOW, "Small leak")
    db.refresh(equipment)
    assert equipment.status == EquipmentStatus.DEFECTIVE


@pytest.mark.parametrize("status", [EquipmentStatus.AVAILABLE, EquipmentStatus.RESERVED])
def test_critical_defect_blocks_equipment(db: Session, status: EquipmentStatus) -> None:
    equipment = make_equipment(db, f"mnt-crit-{status.value}")
    equipment.status = status
    db.flush()
    defect = report(db, equipment.id, DefectSeverity.CRITICAL, "Brake failure")
    assert defect.severity == DefectSeverity.CRITICAL
    db.refresh(equipment)
    assert equipment.status == EquipmentStatus.DEFECTIVE


def test_critical_defect_stays_in_service_while_an_intervention_is_running(db: Session) -> None:
    equipment = make_equipment(db, "mnt-crit-in-service")
    add_intervention(db, equipment.id, InterventionStatus.IN_PROGRESS)
    report(db, equipment.id, DefectSeverity.CRITICAL)
    db.refresh(equipment)
    assert equipment.status == EquipmentStatus.IN_SERVICE


def test_critical_defect_on_retired_equipment_does_not_change_status(db: Session) -> None:
    equipment = make_equipment(db, "mnt-crit-retired", status=EquipmentStatus.RETIRED)
    assert report(db, equipment.id, DefectSeverity.CRITICAL).status == DefectStatus.OPEN
    db.refresh(equipment)
    assert equipment.status == EquipmentStatus.RETIRED


def test_resolve_defect_as_false_alarm_frees_the_machine(db: Session) -> None:
    equipment = make_equipment(db, "mnt-false-alarm")
    defect = report(db, equipment.id, DefectSeverity.CRITICAL)
    assert db.get(Equipment, equipment.id).status == EquipmentStatus.DEFECTIVE

    resolved = service.resolve_defect(db, defect.id)

    assert resolved.status == DefectStatus.RESOLVED
    assert resolved.resolved_at is not None
    assert db.get(Equipment, equipment.id).status == EquipmentStatus.AVAILABLE
    # No repair intervention is created for a false alarm.
    assert (
        db.scalars(
            select(ServiceIntervention).where(ServiceIntervention.equipment_id == equipment.id)
        ).all()
        == []
    )
    # Resolving again changes nothing.
    assert service.resolve_defect(db, defect.id).resolved_at == resolved.resolved_at


def test_resolve_missing_defect_raises_not_found(db: Session) -> None:
    with pytest.raises(NotFoundError, match="Defect not found"):
        service.resolve_defect(db, 99999999)


def test_turning_defective_notifies_the_fleet_manager_of_upcoming_bookings(db: Session) -> None:
    equipment = make_equipment(db, "mnt-defect-bookings")
    site = make_site(db)
    today = date.today()
    upcoming = add_reservation(db, equipment.id, site.id, today, today + timedelta(days=2))
    add_reservation(db, equipment.id, site.id, today - timedelta(days=5), today - timedelta(days=3))
    add_reservation(
        db,
        equipment.id,
        site.id,
        today + timedelta(days=4),
        today + timedelta(days=5),
        ReservationStatus.PENDING,
    )

    def notes() -> list[Notification]:
        return list(
            db.scalars(
                select(Notification).where(
                    Notification.role == Role.FLEET_MANAGER,
                    Notification.key.like(f"defect-booking:{equipment.id}:%"),
                )
            ).all()
        )

    report(db, equipment.id, DefectSeverity.CRITICAL)

    # Only the approved booking that has not ended yet; past and pending ones are left out.
    assert [(note.key, note.link) for note in notes()] == [
        (f"defect-booking:{equipment.id}:{upcoming.id}", "/reservations")
    ]
    # A second critical defect on a machine that is already defective does not notify again.
    report(db, equipment.id, DefectSeverity.CRITICAL, "Second fault")
    assert len(notes()) == 1


def test_report_defect_on_missing_equipment_raises_not_found(db: Session) -> None:
    with pytest.raises(NotFoundError, match="Equipment not found"):
        report(db, 99999999, DefectSeverity.CRITICAL)


@pytest.mark.parametrize("description", ["", "   ", "x" * 2001])
def test_defect_schema_rejects_invalid_description(description: str) -> None:
    with pytest.raises(ValidationError):
        DefectCreate(equipment_id=1, description=description, severity=DefectSeverity.LOW)


def test_defect_schema_rejects_unknown_severity() -> None:
    with pytest.raises(ValidationError):
        DefectCreate(equipment_id=1, description="Noise", severity="catastrophic")  # type: ignore[arg-type]


def test_list_defects_filters_by_equipment_and_open(db: Session) -> None:
    first = make_equipment(db, "mnt-list-1")
    second = make_equipment(db, "mnt-list-2")
    a = report(db, first.id, DefectSeverity.LOW, "A")
    b = report(db, first.id, DefectSeverity.MEDIUM, "B")
    c = report(db, second.id, DefectSeverity.LOW, "C")
    b.status = DefectStatus.RESOLVED
    db.flush()

    assert [item.id for item in service.list_defects(db, equipment_id=first.id)] == [a.id, b.id]
    assert [item.id for item in service.list_defects(db, equipment_id=second.id)] == [c.id]
    assert [
        item.id for item in service.list_defects(db, equipment_id=first.id, open_only=True)
    ] == [a.id]
    assert [
        item.id for item in service.list_defects(db, equipment_id=first.id, open_only=False)
    ] == [b.id]
    assert service.list_defects(db, equipment_id=99999999) == []


def test_list_defects_without_filters_returns_all_ordered(db: Session) -> None:
    equipment = make_equipment(db, "mnt-list-all")
    a = report(db, equipment.id, DefectSeverity.LOW)
    b = report(db, equipment.id, DefectSeverity.LOW)
    ids = [item.id for item in service.list_defects(db)]
    assert ids == sorted(ids)
    assert a.id in ids
    assert b.id in ids


def test_plan_due_revisions_skips_a_machine_another_transaction_is_planning(
    db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    busy = make_equipment(
        db,
        "plan-busy",
        service_interval_days=30,
        last_service_at=datetime(2026, 10, 1, tzinfo=UTC),
    )
    monkeypatch.setattr(service, "_lock_unless_busy", lambda _db, equipment_id: False)

    created = service.plan_due_revisions(db, TODAY)

    assert busy.id not in {item.equipment_id for item in created}


def test_plan_due_revisions_checks_again_after_locking(
    db: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    raced = make_equipment(
        db,
        "plan-raced",
        service_interval_days=30,
        last_service_at=datetime(2026, 10, 1, tzinfo=UTC),
    )
    # Another request commits a revision between the first check and the lock.
    answers: dict[int, list[bool]] = {raced.id: [False, True]}
    original = service._has_open_revision

    def has_open_revision(session: Session, equipment_id: int) -> bool:
        if equipment_id in answers and answers[equipment_id]:
            return answers[equipment_id].pop(0)
        return original(session, equipment_id)

    monkeypatch.setattr(service, "_has_open_revision", has_open_revision)

    created = service.plan_due_revisions(db, TODAY)

    assert raced.id not in {item.equipment_id for item in created}
    assert answers[raced.id] == []


def test_lock_unless_busy_locks_existing_equipment(db: Session) -> None:
    item = make_equipment(db, "plan-lock")
    assert service._lock_unless_busy(db, item.id) is True
    assert service._lock_unless_busy(db, 999_999_999) is False
