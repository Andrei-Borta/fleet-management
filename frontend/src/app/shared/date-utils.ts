import { formatDate } from '@angular/common';

/** Format a local calendar date for APIs that accept ISO dates. */
export function toLocalIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Shift a local date by calendar months, clamping to the last day of the target month. */
export function addCalendarMonths(date: Date, months: number): Date {
  const firstOfTarget = new Date(date.getFullYear(), date.getMonth() + months, 1);
  const lastDay = new Date(firstOfTarget.getFullYear(), firstOfTarget.getMonth() + 1, 0).getDate();
  firstOfTarget.setDate(Math.min(date.getDate(), lastDay));
  return firstOfTarget;
}

/**
 * A date range as the style guide writes it (§6): "12–14 Nov 2026", "28 Nov – 2 Dec 2026",
 * "28 Dec 2026 – 2 Jan 2027". Takes ISO dates (yyyy-mm-dd).
 */
export function formatDateRange(start: string, end: string): string {
  const [sy, sm] = start.split('-');
  const [ey, em] = end.split('-');
  const fmt = (value: string, pattern: string) => formatDate(value, pattern, 'en-US');
  if (start === end) return fmt(start, 'dd MMM yyyy');
  if (sy === ey && sm === em) return `${fmt(start, 'dd')}–${fmt(end, 'dd MMM yyyy')}`;
  if (sy === ey) return `${fmt(start, 'dd MMM')} – ${fmt(end, 'dd MMM yyyy')}`;
  return `${fmt(start, 'dd MMM yyyy')} – ${fmt(end, 'dd MMM yyyy')}`;
}
