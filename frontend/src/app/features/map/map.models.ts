// Mirrors LatestPositionRead in backend/app/modules/logistics/schemas.py.

import { EquipmentStatus } from '../equipment/equipment.models';
import { LocationSummary } from '../locations/locations.models';

/** The latest known GPS fix of a machine, one row per machine. */
export interface LatestPosition {
  equipment_id: number;
  equipment_name: string;
  equipment_status: EquipmentStatus;
  location: LocationSummary | null;
  lat: number;
  lng: number;
  recorded_at: string;
}

/** A machine placed on the map, joined with its type from `GET /equipment` for the type filter. */
export interface MachineMarker extends LatestPosition {
  equipment_type: string | null;
}
