import { Equipment } from './equipment.models';

/**
 * Days until the time-based service is due (negative when late), from the last service date and the
 * interval in days. Null when the machine has no interval or no service date. Hour-based intervals are
 * covered by `GET /maintenance/due`.
 */
export function serviceDueInDays(
  item: Pick<Equipment, 'service_interval_days' | 'last_service_at'>,
  today = new Date(),
): number | null {
  if (item.service_interval_days == null || !item.last_service_at) return null;
  const due = new Date(item.last_service_at);
  due.setDate(due.getDate() + item.service_interval_days);
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const end = new Date(due.getFullYear(), due.getMonth(), due.getDate());
  return Math.round((end.getTime() - start.getTime()) / 86_400_000);
}
