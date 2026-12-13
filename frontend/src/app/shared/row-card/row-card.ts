import { Component, input } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';

/**
 * A wide list row (STYLE_GUIDE, Lists): a picture on the left (`rowMedia`), the title and facts in
 * the middle (`heading` + default content), the status and actions on the right (`rowAside`).
 * With a `link`, the title is a link that covers the whole card; anything in `rowAside` stays
 * clickable on its own. The title is a heading: `level` 2 under the page title (the default), 3 inside
 * a section with its own h2. Put each card in an `li` of a `ul.card-list`.
 */
@Component({
  selector: 'app-row-card',
  imports: [NgTemplateOutlet, RouterLink],
  template: `
    <div class="media"><ng-content select="[rowMedia]" /></div>
    <div class="body">
      <ng-template #title>
        @if (link(); as target) {
          <a class="stretched" [routerLink]="target">{{ heading() }}</a>
        } @else {
          {{ heading() }}
        }
      </ng-template>
      @if (level() === 3) {
        <h3 class="title"><ng-container [ngTemplateOutlet]="title" /></h3>
      } @else {
        <h2 class="title"><ng-container [ngTemplateOutlet]="title" /></h2>
      }
      @if (subtitle()) {
        <span class="serial">{{ subtitle() }}</span>
      }
      <div class="facts"><ng-content /></div>
    </div>
    <div class="aside"><ng-content select="[rowAside]" /></div>
  `,
  host: { '[class.linked]': '!!link()' },
  styles: `
    :host {
      position: relative;
      display: grid;
      grid-template-columns: 132px minmax(0, 1fr) auto;
      gap: var(--space-4);
      align-items: center;
      min-height: 104px;
      padding: var(--space-2) var(--space-4) var(--space-2) var(--space-2);
      background: var(--color-surface);
      border: 1px solid var(--color-border-soft);
      border-radius: var(--radius-md);
      transition: border-color 120ms ease;
    }
    :host(.linked:hover) {
      border-color: var(--color-border);
    }
    /* Keyboard focus rings the whole card the link covers, not just the title text. */
    :host(.linked:has(.stretched:focus-visible)) {
      outline: 2px solid var(--color-focus-ring);
      outline-offset: 2px;
    }
    .media {
      width: 132px;
      height: 84px;
      display: grid;
      overflow: hidden;
      border-radius: var(--radius-sm);
    }
    .title {
      margin: 0;
      font-family: var(--font-heading);
      font-size: var(--text-lead);
      font-weight: 600;
      line-height: 1.3;
      color: var(--color-text);
    }
    .stretched {
      color: inherit;
      text-decoration: none;

      &::after {
        content: '';
        position: absolute;
        inset: 0;
        border-radius: inherit;
      }
      &:hover {
        text-decoration: underline;
      }
      &:focus-visible {
        outline: none;
      }
    }
    .serial {
      font-family: var(--font-mono);
      font-size: var(--text-caption);
      color: var(--color-text-muted);
    }
    .facts {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-1) var(--space-4);
      margin-top: 6px;
      font-size: var(--text-small);
      color: var(--color-text-2);
    }
    .facts:empty {
      display: none;
    }
    .aside {
      position: relative;
      z-index: 1;
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      gap: var(--space-2);
      text-align: right;
    }
    @media (max-width: 599px) {
      :host {
        grid-template-columns: 64px minmax(0, 1fr);
        gap: var(--space-2) var(--space-3);
        padding: var(--space-3);
        align-items: start;
      }
      .media {
        width: 64px;
        height: 48px;
      }
      .aside {
        grid-column: 1 / -1;
        flex-direction: row;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        text-align: left;
      }
    }
  `,
})
export class RowCard {
  readonly heading = input.required<string>();
  readonly subtitle = input('');
  readonly link = input<unknown[] | string | null>(null);
  readonly level = input<2 | 3>(2);
}
