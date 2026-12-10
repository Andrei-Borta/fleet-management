import { Component, input } from '@angular/core';

import { EquipmentImage } from '../equipment-image/equipment-image';

/**
 * The big machine panel (docs/STYLE_GUIDE.md §6.6): photo on the left, identity and key facts in the
 * middle, a 2×2 grid of stat tiles on the right. Project content into the slots:
 * `[heroTags]` (badges above the name), `[heroNote]` (one problem or action line), `[heroFacts]`
 * (`.hero-fact` items) and `[heroStats]` (one `.stat-grid` of `.stat-tile` items).
 */
@Component({
  selector: 'app-equipment-hero',
  imports: [EquipmentImage],
  template: `
    <div class="photo">
      <app-equipment-image size="hero" [type]="type()" [alt]="photoAlt()" />
    </div>
    <div class="facts">
      <div class="identity">
        <div class="tags"><ng-content select="[heroTags]" /></div>
        <div class="name" data-testid="hero-name">{{ name() }}</div>
        @if (subtitle()) {
          <div class="sub">{{ subtitle() }}</div>
        }
      </div>
      <ng-content select="[heroNote]" />
      <div class="hero-facts"><ng-content select="[heroFacts]" /></div>
    </div>
    <div class="stats"><ng-content select="[heroStats]" /></div>
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: minmax(200px, 0.9fr) minmax(260px, 1.3fr) minmax(250px, 0.85fr);
      align-items: stretch;
      min-height: 300px;
      background: var(--color-surface);
      border: 1px solid var(--color-border);
      border-radius: var(--radius-md);
      min-width: 0;
    }
    .photo {
      display: grid;
      place-items: center;
      padding: var(--space-4) var(--space-1) var(--space-3) var(--space-4);
    }
    .photo app-equipment-image {
      max-width: 440px;
    }
    .facts {
      display: flex;
      flex-direction: column;
      gap: var(--space-5);
      min-width: 0;
      padding: var(--space-5) var(--space-3) var(--space-5) var(--space-2);
    }
    .tags {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
      align-items: center;
    }
    .tags:empty {
      display: none;
    }
    .name {
      margin: var(--space-2) 0 var(--space-1);
      font-family: var(--font-heading);
      font-size: clamp(24px, 2.3vw, var(--text-hero));
      font-weight: 600;
      line-height: 1.08;
      letter-spacing: -0.025em;
      overflow-wrap: anywhere;
    }
    .sub {
      color: var(--color-text-muted);
    }
    .hero-facts {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-3) 0;
      margin: auto 0 0;
    }
    .stats {
      display: flex;
      padding: var(--space-2);
    }
    .stats > * {
      flex: 1;
    }
    /* Carousel use: the machine slides in while the stats beside it stay put. */
    :host(.slide) .photo,
    :host(.slide) .facts {
      animation: hero-slide-in 420ms cubic-bezier(0.2, 0.7, 0.2, 1);
    }
    :host(.slide.back) .photo,
    :host(.slide.back) .facts {
      animation-name: hero-slide-in-back;
    }
    @keyframes hero-slide-in {
      from { opacity: 0; transform: translateX(32px); }
      to { opacity: 1; transform: none; }
    }
    @keyframes hero-slide-in-back {
      from { opacity: 0; transform: translateX(-32px); }
      to { opacity: 1; transform: none; }
    }
    @media (prefers-reduced-motion: reduce) {
      :host(.slide) .photo,
      :host(.slide) .facts {
        animation: none;
      }
    }
    @media (max-width: 1320px) {
      :host {
        grid-template-columns: minmax(200px, 1fr) 1.3fr;
      }
      .stats {
        grid-column: 1 / -1;
        padding-top: 0;
      }
    }
    @media (max-width: 700px) {
      :host {
        grid-template-columns: 1fr;
      }
      .photo {
        padding: var(--space-3) var(--space-5) 0;
      }
      .photo app-equipment-image {
        max-width: 260px;
      }
      .facts {
        padding: 0 var(--space-4) var(--space-3);
        gap: var(--space-4);
      }
    }
  `,
})
export class EquipmentHero {
  readonly type = input.required<string | null | undefined>();
  readonly name = input.required<string>();
  readonly subtitle = input<string>('');
  readonly photoAlt = input<string>('');
}
