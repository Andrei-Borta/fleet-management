import { Equipment } from '../equipment/equipment.models';
import { serviceDueInDays } from '../equipment/service-due-days';
import { Defect } from '../maintenance/maintenance.models';

/** Why a machine is in the dashboard hero. */
export type SpotlightReason = 'critical_defect' | 'defective' | 'in_service' | 'service_overdue';

export interface Spotlight {
  equipment: Equipment;
  reason: SpotlightReason;
  /** The open defect behind the reason, if any (oldest first). */
  defect: Defect | null;
  /** Days until the time-based service (negative when late); null without an interval. */
  serviceDays: number | null;
}

const byOldest = (a: Defect, b: Defect) => a.reported_at.localeCompare(b.reported_at);

/**
 * Machines that need attention, most urgent first: open critical defects (oldest first), then other
 * defective machines, then machines in service, then overdue time-based services (most overdue first).
 * Each machine appears once.
 */
export function pickSpotlights(
  equipment: Equipment[],
  openDefects: Defect[],
  today = new Date(),
  limit = 5,
): Spotlight[] {
  const byId = new Map(equipment.map((item) => [item.id, item]));
  const defectFor = (id: number) =>
    openDefects.filter((defect) => defect.equipment_id === id).sort(byOldest)[0] ?? null;
  const picked: Spotlight[] = [];
  const seen = new Set<number>();
  const add = (item: Equipment | undefined, reason: SpotlightReason) => {
    if (!item || seen.has(item.id) || picked.length >= limit) return;
    seen.add(item.id);
    picked.push({ equipment: item, reason, defect: defectFor(item.id), serviceDays: serviceDueInDays(item, today) });
  };

  openDefects
    .filter((defect) => defect.severity === 'critical' && byId.has(defect.equipment_id))
    .sort(byOldest)
    .forEach((defect) => add(byId.get(defect.equipment_id), 'critical_defect'));
  equipment.filter((item) => item.status === 'defective').forEach((item) => add(item, 'defective'));
  equipment.filter((item) => item.status === 'in_service').forEach((item) => add(item, 'in_service'));
  equipment
    .filter((item) => item.status !== 'retired')
    .map((item) => ({ item, days: serviceDueInDays(item, today) }))
    .filter((entry): entry is { item: Equipment; days: number } => entry.days !== null && entry.days < 0)
    .sort((a, b) => a.days - b.days)
    .forEach((entry) => add(entry.item, 'service_overdue'));
  return picked;
}

/** The machine that most needs attention, or null when nothing does. */
export function pickSpotlight(
  equipment: Equipment[],
  openDefects: Defect[],
  today = new Date(),
): Spotlight | null {
  return pickSpotlights(equipment, openDefects, today, 1)[0] ?? null;
}
