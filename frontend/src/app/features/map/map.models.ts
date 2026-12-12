// Mirrors LatestPositionRead in backend/app/modules/logistics/schemas.py.

import { EquipmentStatus } from '../equipment/equipment.models';
import { LocationSummary } from '../locations/locations.models';

/** The latest known GPS fix of a machine, one row per machine. */
export interface LatestPosition {
  equipment_id: number;
  equipment_name: string;
  equipment_status: EquipmentStatus;
  equipment_type: string | null;
  location: LocationSummary | null;
  location_id: number | null;
  /** No fix for more than five minutes: the tracker is offline, the place is its last known one. */
  is_offline: boolean;
  lat: number;
  lng: number;
  recorded_at: string;
}

/** A machine placed on the map. */
export type MachineMarker = LatestPosition;
