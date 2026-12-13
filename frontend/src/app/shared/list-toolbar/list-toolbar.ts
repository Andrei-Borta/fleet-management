import { Component, input, model } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';

import { SortOption } from './sort';

/**
 * The bar above a list (STYLE_GUIDE, Lists): a search box, filter chips, a result count and a
 * "Sort by" menu. Filters are projected: put `toolbarFilter` on a
 * `<mat-form-field class="chip-field" appearance="outline" subscriptSizing="dynamic">` around a
 * `mat-select`. Set `searchable` false for no search box and `sortOptions` empty for no sort menu.
 */
@Component({
  selector: 'app-list-toolbar',
  imports: [FormsModule, MatFormFieldModule, MatInputModule, MatSelectModule],
  // With a `label`, the toolbar is a named search landmark ("Map filters"), so screen readers can jump to it.
  host: { '[attr.role]': "label() ? 'search' : null", '[attr.aria-label]': 'label() || null' },
  template: `
    @if (searchable()) {
      <label class="search">
        <span class="material-symbols-rounded" aria-hidden="true">search</span>
        <input
          type="text"
          inputmode="search"
          data-testid="list-search"
          [attr.aria-label]="searchLabel()"
          [placeholder]="searchLabel()"
          [ngModel]="search()"
          (ngModelChange)="search.set($event)"
        />
      </label>
    }
    <div class="filters">
      <ng-content select="[toolbarFilter]" />
    </div>
    <div class="end">
      @if (count()) {
        <span class="count" data-testid="list-count">{{ count() }}</span>
      }
      @if (sortOptions().length) {
        <mat-form-field
          class="chip-field sort-field"
          appearance="outline"
          subscriptSizing="dynamic"
        >
          <mat-label>Sort by</mat-label>
          <mat-select data-testid="list-sort" [ngModel]="sort()" (ngModelChange)="sort.set($event)">
            @for (option of sortOptions(); track option.value) {
              <mat-option [value]="option.value">{{ option.label }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
      }
    </div>
  `,
  styles: `
    :host {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-2);
      padding: var(--space-2);
      margin-bottom: var(--space-3);
      background: var(--color-surface);
      border: 1px solid var(--color-border-soft);
      border-radius: var(--radius-lg);
    }
    .search {
      flex: 1 1 260px;
      display: flex;
      align-items: center;
      gap: var(--space-2);
      height: 40px;
      padding: 0 var(--space-3);
      border-radius: var(--radius-md);
      background: var(--color-surface-alt);
      color: var(--color-text-muted);
      cursor: text;

      &:focus-within {
        outline: 2px solid var(--color-focus-ring);
        outline-offset: 2px;
      }
      input {
        flex: 1;
        min-width: 0;
        border: 0;
        background: transparent;
        color: var(--color-text);
        font: inherit;
        outline: none;
      }
    }
    .filters,
    .end {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-2);
    }
    .filters {
      // Lets a wide filter (a segmented toggle) scroll inside the bar on phones instead of widening the page.
      min-width: 0;
      max-width: 100%;
    }
    .filters:empty {
      display: none;
    }
    .end {
      margin-left: auto;
    }
    .count {
      font-family: var(--font-mono);
      font-size: var(--text-caption);
      color: var(--color-text-muted);
      padding: 0 var(--space-1);
      white-space: nowrap;
    }
    @media (max-width: 599px) {
      .search {
        flex-basis: 100%;
        height: var(--target-min);
      }
      // Filters wrap and share the width, so none hides off the edge.
      .filters {
        flex: 1 1 100%;
      }
    }
  `,
})
export class ListToolbar {
  readonly search = model('');
  readonly searchable = input(true);
  readonly searchLabel = input('Search by name');
  readonly count = input('');
  readonly label = input('');
  readonly sortOptions = input<SortOption[]>([]);
  readonly sort = model('');
}
