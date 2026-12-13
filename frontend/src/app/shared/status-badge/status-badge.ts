import { Component, computed, input } from '@angular/core';

export type Status =
  | 'available'
  | 'reserved'
  | 'in_service'
  | 'defective'
  | 'retired'
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'cancelled'
  | 'planned'
  | 'in_progress'
  | 'done'
  | 'active'
  | 'inactive'
  | 'requested'
  | 'completed'
  | 'archived'
  | 'not_checked'
  | 'checked'
  | 'blocked'
  | 'critical'
  | 'medium'
  | 'low';

const TONE: Record<Status, string> = {
  planned: 'pending',
  not_checked: 'pending',
  checked: 'available',
  blocked: 'defective',
  critical: 'defective',
  medium: 'pending',
  low: 'retired',
  in_progress: 'service',
  done: 'available',
  available: 'available',
  approved: 'available',
  reserved: 'reserved',
  in_service: 'service',
  defective: 'defective',
  rejected: 'defective',
  retired: 'retired',
  cancelled: 'retired',
  pending: 'pending',
  active: 'available',
  inactive: 'retired',
  requested: 'pending',
  completed: 'available',
  archived: 'retired',
};

/** The tone (`--status-<tone>-dot` etc.) behind a status, for places that cannot use `<app-status-badge>` directly. */
export function statusTone(status: Status): string {
  return TONE[status];
}

/** The ONLY way to render a status (docs/STYLE_GUIDE.md §3.4). */
@Component({
  selector: 'app-status-badge',
  template: `<span class="dot"></span>{{ label() }}`,
  host: {
    '[attr.data-status]': 'status()',
    '[style.--dot]': '"var(--status-" + tone() + "-dot)"',
  },
  styles: `
    /* Calm pill: neutral text and outline, the status colour lives in the dot (STYLE_GUIDE §3.4). */
    :host {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 0 9px;
      border: 1px solid var(--color-border);
      border-radius: 999px;
      font-size: var(--text-caption);
      font-weight: 500;
      line-height: 20px;
      white-space: nowrap;
      color: var(--color-text-2);
      background: var(--color-surface);
    }
    .dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: var(--dot);
    }
  `,
})
export class StatusBadge {
  readonly status = input.required<Status>();
  protected readonly tone = computed(() => statusTone(this.status()));
  protected readonly label = computed(() => {
    // On site "in service" means "working", so a machine at the mechanic reads "In workshop" (STYLE_GUIDE §3.4).
    if (this.status() === 'in_service') return 'In workshop';
    if (this.status() === 'checked') return 'Checked today';
    const s = this.status().replace('_', ' ');
    return s.charAt(0).toUpperCase() + s.slice(1);
  });
}
