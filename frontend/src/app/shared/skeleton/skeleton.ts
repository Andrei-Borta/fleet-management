import { Component, computed, input } from '@angular/core';

/**
 * Placeholder shaped like the content that is loading (STYLE_GUIDE §6.7: skeletons, never spinners).
 * `rows` draws list rows with a thumbnail and two text lines; `block` fills the space (maps, charts).
 * It keeps role="progressbar" and a label, so screen readers hear what is loading.
 */
@Component({
  selector: 'app-skeleton',
  host: {
    role: 'progressbar',
    '[attr.aria-label]': 'label()',
    'aria-busy': 'true',
    '[class.block]': "shape() === 'block'",
  },
  template: `
    @if (shape() === 'rows') {
      @for (row of rowList(); track row) {
        <span class="row" aria-hidden="true">
          @if (thumb()) {
            <span class="bone thumb"></span>
          }
          <span class="lines">
            <span class="bone line" [style.width.%]="70 - (row % 3) * 12"></span>
            <span class="bone line short"></span>
          </span>
        </span>
      }
    } @else {
      <span class="bone fill" aria-hidden="true"></span>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--space-3);
      padding: var(--space-3) var(--space-4);
    }
    :host(.block) {
      padding: 0;
      height: 100%;
      min-height: inherit;
    }
    .row {
      display: flex;
      align-items: center;
      gap: var(--space-3);
      min-height: var(--target-min);
    }
    .lines {
      display: grid;
      flex: 1;
      gap: var(--space-2);
    }
    .bone {
      display: block;
      border-radius: var(--radius-sm);
      background: linear-gradient(
          90deg,
          transparent 0%,
          var(--color-skeleton-shine) 50%,
          transparent 100%
        )
        0 0 / 200% 100% no-repeat,
        var(--color-skeleton);
      animation: shine 1.4s ease-in-out infinite;
    }
    .thumb {
      width: var(--target-min);
      height: var(--target-min);
      flex: none;
    }
    .line {
      height: var(--space-3);
    }
    .short {
      width: 40%;
      height: calc(var(--space-3) - 2px);
    }
    .fill {
      width: 100%;
      height: 100%;
      min-height: inherit;
      border-radius: inherit;
    }
    @keyframes shine {
      from {
        background-position: 100% 0, 0 0;
      }
      to {
        background-position: -100% 0, 0 0;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .bone {
        animation: none;
      }
    }
  `,
})
export class Skeleton {
  readonly label = input.required<string>();
  readonly shape = input<'rows' | 'block'>('rows');
  readonly rows = input(4);
  readonly thumb = input(true);
  protected readonly rowList = computed(() => Array.from({ length: this.rows() }, (_, i) => i));
}
