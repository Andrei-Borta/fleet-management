import { Component, computed, inject, input } from '@angular/core';

import { ThemeService } from '../../core/theme.service';

/** Equipment types that have their own photo in `public/equipment/`. Anything else uses `generic`. */
export const EQUIPMENT_PHOTO_TYPES = ['excavator', 'crane', 'loader', 'bulldozer', 'compactor'] as const;

/** Photo file for an equipment type: one image per type, a dark render in the dark theme. */
export function equipmentPhoto(type: string | null | undefined, dark = false): string {
  const key = (type ?? '').trim().toLowerCase();
  const name = (EQUIPMENT_PHOTO_TYPES as readonly string[]).includes(key) ? key : 'generic';
  return `equipment/${name}${dark ? '-dark' : ''}.webp`;
}

/**
 * Cut-out photo of a machine, picked by equipment type (docs/STYLE_GUIDE.md §6.6).
 * `thumb` sits in table rows and lists, `hero` fills the detail and dashboard hero.
 */
@Component({
  selector: 'app-equipment-image',
  template: `<img [src]="src()" [alt]="alt()" loading="lazy" decoding="async" draggable="false" />`,
  host: { '[class]': 'size()' },
  styles: `
    :host {
      display: inline-grid;
      place-items: center;
      flex: none;
      overflow: hidden;
    }
    img {
      display: block;
      width: 100%;
      height: 100%;
      object-fit: contain;
    }
    :host(.thumb) {
      width: 52px;
      height: 38px;
      border: 1px solid var(--color-border-soft);
      border-radius: var(--radius-sm);
      background: var(--color-surface-alt);
    }
    :host(.thumb) img {
      width: 112%;
      height: 112%;
    }
    :host(.hero) {
      position: relative;
      width: 100%;
      aspect-ratio: 4 / 3;
    }
    :host(.hero)::before {
      content: '';
      position: absolute;
      left: 12%;
      right: 6%;
      bottom: 12%;
      height: 26%;
      border-radius: 50%;
      background: radial-gradient(closest-side, var(--photo-glow), transparent);
      filter: blur(6px);
    }
    :host(.hero) img {
      position: relative;
    }
  `,
})
export class EquipmentImage {
  readonly type = input.required<string | null | undefined>();
  readonly size = input<'thumb' | 'hero'>('thumb');
  /** Leave empty for decorative use next to the machine's name. */
  readonly alt = input('');
  private readonly theme = inject(ThemeService);
  protected readonly src = computed(() => equipmentPhoto(this.type(), this.theme.isDark()));
}
