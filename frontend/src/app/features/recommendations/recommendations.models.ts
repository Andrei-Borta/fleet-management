// Mirrors backend/app/modules/recommendations/schemas.py.

/** Item of `GET /recommendations/maintenance`, soonest service first. */
export interface MaintenanceForecast {
  equipment_id: number;
  equipment_name: string;
  /** Average engine hours per day over the last 30 days. */
  avg_daily_hours: number;
  /** ISO dates; null when the machine has no interval of that kind. */
  predicted_by_days: string | null;
  predicted_by_hours: string | null;
  /** The earlier of the two predictions. */
  predicted_service_date: string | null;
  /** Which interval gives `predicted_service_date`. */
  basis: 'days' | 'hours' | null;
}
