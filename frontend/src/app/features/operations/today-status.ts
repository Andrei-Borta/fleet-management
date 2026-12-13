import { Equipment } from '../equipment/equipment.models';
import { ChecklistRead } from './operations.models';

/** A machine's safety state for today, as the Today board shows it. */
export type TodayState = 'not_checked' | 'checked' | 'blocked' | 'in_workshop';

export interface TodayStatus {
  state: TodayState;
  /** Today's latest checklist for the machine, if any. */
  checklist: ChecklistRead | null;
  /** Critical items that failed on that checklist (names), for a blocked machine. */
  failed: string[];
}

/**
 * Today's state of one machine. `todays` holds today's checklists for every machine; only the
 * machine's latest one (highest id) counts. A machine in the workshop is just that (it can't be
 * checked or used until maintenance hands it back); a defective machine is blocked whatever today's
 * checks say; a machine repaired since a failed check needs a new one.
 */
export function todayStatus(machine: Equipment, todays: readonly ChecklistRead[]): TodayStatus {
  const checklist =
    todays.filter((item) => item.equipment_id === machine.id).sort((a, b) => b.id - a.id)[0] ?? null;
  const failed = checklist ? checklist.items.filter((item) => item.critical && !item.ok).map((item) => item.name) : [];
  if (machine.status === 'in_service') return { state: 'in_workshop', checklist, failed };
  if (machine.status === 'defective') return { state: 'blocked', checklist, failed };
  if (checklist && failed.length === 0) return { state: 'checked', checklist, failed };
  return { state: 'not_checked', checklist, failed: [] };
}

/** Today's date in the browser's local time, as `YYYY-MM-DD`. */
export function localToday(now = new Date()): string {
  const offset = now.getTimezoneOffset() * 60_000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}
