"""Business logic for construction sites."""

from datetime import date

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import ConflictError, InvalidDataError, NotFoundError
from app.modules.logistics.service import (
    has_equipment,
    has_open_transfers,
    site_location,
    sync_site_location,
)
from app.modules.reservations.service import (
    has_approved_outside_site_dates,
    has_open_reservations,
)
from app.modules.sites.models import Site
from app.modules.sites.schemas import SiteCreate, SiteUpdate


def list_sites(db: Session, include_archived: bool = False) -> list[Site]:
    query = select(Site).order_by(Site.id)
    if not include_archived:
        query = query.where(Site.archived.is_(False))
    return list(db.scalars(query).all())


def get_site(db: Session, site_id: int, *, for_update: bool = False) -> Site:
    site = db.get(Site, site_id, with_for_update=for_update)
    if site is None:
        raise NotFoundError("Site not found")
    return site


def create_site(db: Session, data: SiteCreate) -> Site:
    """Create the site together with its location."""
    site = Site(**data.model_dump(exclude={"lat", "lng"}))
    db.add(site)
    db.flush()
    sync_site_location(db, site, data.lat, data.lng)
    db.commit()
    db.refresh(site)
    return site


def update_site(db: Session, site_id: int, data: SiteUpdate) -> Site:
    # Locked so that a reservation cannot be approved against the dates being replaced.
    site = get_site(db, site_id, for_update=True)
    changes = data.model_dump(exclude_unset=True)
    start_date = changes.get("start_date", site.start_date)
    end_date = changes.get("end_date", site.end_date)
    if end_date < start_date:
        raise InvalidDataError("end_date must not be before start_date")
    if ("start_date" in changes or "end_date" in changes) and has_approved_outside_site_dates(
        db, site_id, start_date, end_date
    ):
        raise ConflictError("Site dates must include all approved reservations")
    if changes.get("archived") and not site.archived:
        _check_can_archive(db, site_id)
    lat, lng = changes.pop("lat", None), changes.pop("lng", None)
    for field, value in changes.items():
        setattr(site, field, value)
    # The location follows the site's name and address.
    sync_site_location(db, site, lat, lng)
    db.commit()
    db.refresh(site)
    return site


def _check_can_archive(db: Session, site_id: int) -> None:
    """A site is archived once its work is over: no machines left and no bookings to come."""
    location = site_location(db, site_id)
    if location is not None and has_equipment(db, location.id):
        raise ConflictError("Cannot archive a site where machines are located; move them first")
    if has_open_reservations(db, site_id, date.today()):
        raise ConflictError("Cannot archive a site with pending or upcoming reservations")
    if location is not None and has_open_transfers(db, location.id):
        raise ConflictError("Cannot archive a site with requested or approved transfers")


def archive_site(db: Session, site_id: int) -> Site:
    """Archive a site (soft delete): hidden from lists, history and costs kept."""
    site = get_site(db, site_id, for_update=True)
    if not site.archived:
        _check_can_archive(db, site_id)
        site.archived = True
        db.commit()
        db.refresh(site)
    return site
