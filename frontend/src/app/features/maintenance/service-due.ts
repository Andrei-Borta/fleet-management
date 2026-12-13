import { formatNumber } from '@angular/common';

import { DueEquipment } from './maintenance.models';

/**
 * Time and engine hours left before a service, a limit already reached first: "3 days left · 12 h left",
 * "2 days overdue · 12,5 h left", "engine hours reached · 5 days left". Exactly 0 reads as reached (due
 * now), never as "0 h left". Shared by the dashboard card and the maintenance page so both read the same.
 */
export function serviceDueRemaining(item: DueEquipment): string {
  const reached: string[] = [];
  const left: string[] = [];
  if (item.days_until_due !== null) {
    const days = Math.abs(item.days_until_due);
    const unit = days === 1 ? 'day' : 'days';
    if (item.days_until_due < 0) reached.push(`${days} ${unit} overdue`);
    else if (item.days_until_due === 0) reached.push('due today');
    else left.push(`${days} ${unit} left`);
  }
  if (item.hours_until_due !== null) {
    const hours = formatNumber(Math.abs(item.hours_until_due), 'ro', '1.0-1');
    if (item.hours_until_due < 0) reached.push(`${hours} h overdue`);
    else if (item.hours_until_due === 0) reached.push('engine hours reached');
    else left.push(`${hours} h left`);
  }
  return [...reached, ...left].join(' · ');
}

/** True when a limit is passed (not merely reached), so the service is genuinely late. */
export function serviceLate(item: DueEquipment): boolean {
  return (item.days_until_due ?? 0) < 0 || (item.hours_until_due ?? 0) < 0;
}
