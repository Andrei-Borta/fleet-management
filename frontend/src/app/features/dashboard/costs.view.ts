import { SiteCost } from './costs.models';

/**
 * Budget status of a site: over budget (the backend's `over_budget`, spent > budget, which also covers
 * spending with no budget), close to the limit (80% or more) or on track.
 */
export type CostStatus = 'over' | 'near' | 'ok';

/** The bar's axis runs past the budget, so overspending shows beyond the 100% marker. */
export const AXIS_MAX = 125;

/** Where the budget (100%) sits on the track, in %. */
export const BUDGET_MARK = (100 / AXIS_MAX) * 100;

export function costStatus(s: SiteCost): CostStatus {
  if (s.over_budget) return 'over';
  if (s.budget <= 0) return 'ok';
  return s.percent_used >= 80 ? 'near' : 'ok';
}

export interface BarSegments {
  hours: number;
  fuel: number;
  maintenance: number;
  /** True when spending runs past the end of the axis and the bar is cut off there. */
  clipped: boolean;
  /** Width in % of the track of the part past the budget marker (0 when within budget). */
  overrun: number;
}

/** Segment widths in % of the track, scaled down together so the bar never passes the track's end. */
export function segments(s: SiteCost): BarSegments {
  if (s.budget <= 0) return { hours: 0, fuel: 0, maintenance: 0, clipped: false, overrun: 0 };
  const toTrack = (cost: number) => (Math.max(0, cost) / s.budget) * (100 / AXIS_MAX) * 100;
  const parts = [toTrack(s.hours_cost), toTrack(s.fuel_cost), toTrack(s.maintenance_cost)];
  const sum = parts.reduce((a, b) => a + b, 0);
  const scale = sum > 100 ? 100 / sum : 1;
  const [hours, fuel, maintenance] = parts.map((p) => p * scale);
  const end = Math.min(sum, 100);
  return { hours, fuel, maintenance, clipped: sum > 100, overrun: Math.max(0, end - BUDGET_MARK) };
}

export interface CostTotals {
  budget: number;
  spent: number;
  over: SiteCost[];
  near: SiteCost[];
}

export function totals(sites: SiteCost[]): CostTotals {
  return {
    budget: sites.reduce((a, s) => a + s.budget, 0),
    spent: sites.reduce((a, s) => a + s.spent, 0),
    over: sites.filter((s) => costStatus(s) === 'over'),
    near: sites.filter((s) => costStatus(s) === 'near'),
  };
}
