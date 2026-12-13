import { Component, computed, effect, inject, input, signal } from '@angular/core';

import { MatIconModule } from '@angular/material/icon';

import { ThemeService } from '../../core/theme.service';
import { EQUIPMENT_PLACEHOLDERS } from './equipment-placeholders';

/** Equipment types that have their own photo in `public/equipment/`. Anything else uses `generic`. */
export const EQUIPMENT_PHOTO_TYPES = ['excavator', 'crane', 'loader', 'bulldozer', 'compactor'] as const;

/** Photo file for an equipment type: one image per type, a dark render in the dark theme. */
export function equipmentPhoto(type: string | null | undefined, dark = false): string {
  const key = (type ?? '').trim().toLowerCase();
  const name = (EQUIPMENT_PHOTO_TYPES as readonly string[]).includes(key) ? key : 'generic';
  return `equipment/${name}${dark ? '-dark' : ''}.webp`;
}

/**
 * Cut-out photo of a machine, picked by equipment type (docs/STYLE_GUIDE.md §6.5).
 * `thumb` sits in small rows, `card` fills a row card's picture box, `hero` fills the detail and dashboard hero.
 */
@Component({
  selector: 'app-equipment-image',
  imports: [MatIconModule],
  template: `
    @if (failed()) {
      <!-- The photo could not load (offline, missing file): a sharp icon instead of a blur forever. -->
      <span class="fallback" [attr.role]="alt() ? 'img' : null" [attr.aria-label]="alt() || null" [attr.aria-hidden]="alt() ? null : 'true'">
        <mat-icon>construction</mat-icon>
      </span>
    } @else {
      <span class="placeholder" aria-hidden="true" [style.background-image]="'url(' + placeholder() + ')'"></span>
      <img [src]="src()" [alt]="alt()" loading="lazy" decoding="async" draggable="false" (load)="loaded.set(true)" (error)="failed.set(true)" />
    }
  `,
  host: { '[class]': 'size()', '[class.loaded]': 'loaded()', '[class.failed]': 'failed()' },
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
      grid-area: 1 / 1;
      opacity: 0;
      transition: opacity 240ms ease-out;
    }
    /* A blurred 24px copy holds the frame until the photo arrives, then fades out under it. */
    .placeholder {
      grid-area: 1 / 1;
      align-self: stretch;
      justify-self: stretch;
      background: center / contain no-repeat;
      filter: blur(6px);
      transition: opacity 240ms ease-out;
    }
    .fallback {
      display: grid;
      place-items: center;
      grid-area: 1 / 1;
      color: var(--color-text-muted);
    }
    :host(.hero) .fallback mat-icon {
      width: var(--text-hero);
      height: var(--text-hero);
      font-size: var(--text-hero);
    }
    :host(.loaded) img {
      opacity: 1;
    }
    :host(.loaded) .placeholder {
      opacity: 0;
    }
    @media (prefers-reduced-motion: reduce) {
      img,
      .placeholder {
        transition: none;
      }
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
    :host(.card) {
      width: 100%;
      height: 100%;
      border-radius: var(--radius-md);
      background: var(--color-surface-alt);
    }
    :host(.card) img {
      width: 92%;
      height: 92%;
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
  readonly size = input<'thumb' | 'card' | 'hero'>('thumb');
  /** Leave empty for decorative use next to the machine's name. */
  readonly alt = input('');
  private readonly theme = inject(ThemeService);
  protected readonly src = computed(() => equipmentPhoto(this.type(), this.theme.isDark()));
  protected readonly placeholder = computed(() => {
    const file = this.src().slice('equipment/'.length, -'.webp'.length);
    return EQUIPMENT_PLACEHOLDERS[file] ?? '';
  });
  protected readonly loaded = signal(false);
  protected readonly failed = signal(false);

  constructor() {
    // A new photo (type or theme change) starts blurred again until it loads, and gets a new try.
    effect(() => {
      this.src();
      this.loaded.set(false);
      this.failed.set(false);
    });
  }
}
