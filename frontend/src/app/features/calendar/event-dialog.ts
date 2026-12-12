import { DatePipe } from '@angular/common';
import { Component, inject } from '@angular/core';
import { MAT_DIALOG_DATA } from '@angular/material/dialog';
import { EditFrame } from '../../shared/edit-frame/edit-frame';
import { Status, StatusBadge } from '../../shared/status-badge/status-badge';
import { CalendarEvent, CalendarEventType } from './calendar.models';

const TITLES: Record<CalendarEventType, string> = {
  reservation: 'Reservation',
  maintenance: 'Maintenance',
  transfer: 'Transfer',
};

@Component({
  selector: 'app-calendar-event-dialog',
  imports: [DatePipe, EditFrame, StatusBadge],
  template: `
    <app-edit-frame
      [equipmentType]="event.equipment.type"
      [heading]="title + ' · ' + event.equipment.name"
    >
      <section class="edit-section">
        <h3>Status</h3>
        <app-status-badge [status]="status" />
      </section>
      <section class="edit-section">
        <h3>Details</h3>
        <dl>
          <dt>Equipment type</dt>
          <dd>{{ typeLabel }}</dd>
          <dt>Site</dt>
          <dd>{{ event.site?.name ?? noSite }}</dd>
          @if (oneDay) {
            <dt>Date</dt>
            <dd>{{ event.start | date: 'dd MMM yyyy' }}</dd>
          } @else {
            <dt>Starts</dt>
            <dd>{{ event.start | date: 'dd MMM yyyy' }}</dd>
            <dt>Ends</dt>
            <dd>{{ event.end ? (event.end | date: 'dd MMM yyyy') : 'Ongoing — no end date' }}</dd>
          }
        </dl>
      </section>
    </app-edit-frame>
  `,
  styles: `
    dl {
      margin: 0;
    }
    dt {
      color: var(--color-text-muted);
      font-size: var(--text-caption);
      margin-top: var(--space-3);
    }
    dt:first-child {
      margin-top: 0;
    }
    dd {
      margin: 0;
    }
  `,
})
export class CalendarEventDialog {
  protected readonly event = inject<CalendarEvent>(MAT_DIALOG_DATA);
  protected readonly status = this.event.status as Status;
  protected readonly title = TITLES[this.event.type];
  /** Sentence case, like every label in the app ("Mobile crane"). */
  protected readonly typeLabel =
    this.event.equipment.type.charAt(0).toUpperCase() + this.event.equipment.type.slice(1);
  /** A one-day event shows one date instead of identical start and end rows. */
  protected readonly oneDay = this.event.end === this.event.start;
  protected readonly noSite =
    this.event.type === 'transfer' ? 'Between depots' : 'Equipment maintenance (no site)';
}
