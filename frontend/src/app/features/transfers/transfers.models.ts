// Mirrors the transfer schemas in backend/app/modules/logistics/schemas.py.

import { LocationSummary } from '../locations/locations.models';

/** `requested` → `approved` → `completed`, or `rejected` / `cancelled`. */
export type TransferStatus = 'requested' | 'approved' | 'completed' | 'rejected' | 'cancelled';

export interface TransferEquipment {
  id: number;
  name: string;
  type: string;
}

export interface TransferUser {
  id: number;
  full_name: string;
  role: 'site_manager' | 'fleet_manager' | 'mechanic' | 'operator';
}

export interface Transfer {
  id: number;
  equipment: TransferEquipment;
  /** Where the machine was when the transfer was requested. */
  from_location: LocationSummary;
  to_location: LocationSummary;
  /** ISO date. */
  transfer_date: string;
  status: TransferStatus;
  /** `null` if the requester's account was removed; `requested_by_role` is always set. */
  requested_by: TransferUser | null;
  requested_by_role: TransferUser['role'];
  note: string | null;
  /** UTC ISO datetime. */
  created_at: string;
  /** UTC ISO datetime, set when the machine arrived (status `completed`). */
  completed_at: string | null;
}

/**
 * `POST /transfers` (site or fleet manager). The machine leaves from its current location.
 * 409 when it is already at `to_location_id`, has an open transfer, is defective or retired, or is
 * booked at another site on `transfer_date`; 422 for a date in the past; 404 for unknown ids.
 */
export interface TransferCreate {
  equipment_id: number;
  to_location_id: number;
  /** ISO date, today or later. */
  transfer_date: string;
  note?: string | null;
}

/**
 * Actions are `POST /transfers/{id}/approve|reject|complete|cancel` (fleet manager only), each
 * returning the updated transfer. Approving re-checks the machine (409 if it broke, was booked
 * elsewhere, moved since or its date has passed); completing moves the machine to `to_location`.
 */
export type TransferAction = 'approve' | 'reject' | 'complete' | 'cancel';

/** Query parameters of `GET /transfers` (newest transfer date first). */
export interface TransferFilters {
  status?: TransferStatus;
  equipment_id?: number;
}
