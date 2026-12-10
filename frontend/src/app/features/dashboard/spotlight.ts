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
 * The machine that most needs attention: an open critical defect, then any defective machine, then a
 * machine in service, then the most overdue time-based service. Null when nothing needs attention.
 */
export function pickSpotlight(
  equipment: Equipment[],
  openDefects: Defect[],
  today = new Date(),
): Spotlight | null {
  const byId = new Map(equipment.map((item) => [item.id, item]));
  const defectFor = (id: number) =>
    openDefects.filter((defect) => defect.equipment_id === id).sort(byOldest)[0] ?? null;
  const make = (item: Equipment | undefined, reason: SpotlightReason): Spotlight | null =>
    item
      ? { equipment: item, reason, defect: defectFor(item.id), serviceDays: serviceDueInDays(item, today) }
      : null;

  const critical = openDefects
    .filter((defect) => defect.severity === 'critical' && byId.has(defect.equipment_id))
    .sort(byOldest)[0];
  if (critical) return make(byId.get(critical.equipment_id), 'critical_defect');

  const defective = equipment.find((item) => item.status === 'defective');
  if (defective) return make(defective, 'defective');

  const inService = equipment.find((item) => item.status === 'in_service');
  if (inService) return make(inService, 'in_service');

  const overdue = equipment
    .filter((item) => item.status !== 'retired')
    .map((item) => ({ item, days: serviceDueInDays(item, today) }))
    .filter((entry): entry is { item: Equipment; days: number } => entry.days !== null && entry.days < 0)
    .sort((a, b) => a.days - b.days)[0];
  if (overdue) return make(overdue.item, 'service_overdue');

  return null;
}
