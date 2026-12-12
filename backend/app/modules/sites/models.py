"""Construction sites and their budgets."""

from datetime import date
from decimal import Decimal

from sqlalchemy import Boolean, CheckConstraint, Numeric, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.db import Base
from app.modules.logistics.models import Location


class Site(Base):
    __tablename__ = "sites"
    __table_args__ = (
        CheckConstraint("budget >= 0", name="ck_sites_budget"),
        CheckConstraint("end_date >= start_date", name="ck_sites_dates"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(200))
    address: Mapped[str] = mapped_column(String(500))
    budget: Mapped[Decimal] = mapped_column(Numeric(14, 2))
    start_date: Mapped[date]
    end_date: Mapped[date]
    archived: Mapped[bool] = mapped_column(Boolean, default=False, server_default="false")
    # Kept in sync by the sites service; deleted with the site.
    location: Mapped[Location | None] = relationship(
        cascade="all, delete-orphan", passive_deletes=True
    )

    @property
    def location_id(self) -> int | None:
        return self.location.id if self.location else None

    @property
    def lat(self) -> Decimal | None:
        return self.location.lat if self.location else None

    @property
    def lng(self) -> Decimal | None:
        return self.location.lng if self.location else None

    @property
    def boundary(self) -> list[list[float]] | None:
        return self.location.boundary if self.location else None
