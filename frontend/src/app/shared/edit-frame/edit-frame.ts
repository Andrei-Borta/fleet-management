import { NgTemplateOutlet } from '@angular/common';
import { booleanAttribute, Component, input } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule } from '@angular/material/dialog';

import { EquipmentImage } from '../equipment-image/equipment-image';

/**
 * The one layout for editing something, in a dialog or on a form page: a header with an icon or
 * machine thumbnail, the fields grouped in sections, an optional map column on the right and a
 * footer bar with the actions. Fields go in the default slot, the map in `[editMap]`, the buttons
 * in `[editActions]`.
 */
@Component({
  selector: 'app-edit-frame',
  imports: [EquipmentImage, MatButtonModule, MatDialogModule, NgTemplateOutlet],
  host: { '[class.page]': 'page()', '[class.card]': 'page()' },
  template: `
    <header class="edit-head">
      @if (equipmentType(); as type) {
        <app-equipment-image class="edit-thumb" [type]="type" />
      } @else if (icon()) {
        <span class="edit-icon material-symbols-rounded" aria-hidden="true">{{ icon() }}</span>
      }
      <div class="edit-titles">
        @if (page()) {
          <h2 class="edit-title">{{ heading() }}</h2>
        } @else {
          <h2 class="edit-title" mat-dialog-title>{{ heading() }}</h2>
        }
        @if (subtitle()) {
          <p class="edit-subtitle">{{ subtitle() }}</p>
        }
      </div>
    </header>
    @if (page()) {
      <div class="edit-body">
        <ng-container *ngTemplateOutlet="body" />
      </div>
    } @else {
      <mat-dialog-content class="edit-body">
        <ng-container *ngTemplateOutlet="body" />
      </mat-dialog-content>
    }
    <footer class="edit-actions"><ng-content select="[editActions]" /></footer>
    <!-- Last in the DOM so the dialog opens on the first field, not on Close. -->
    @if (!page()) {
      <button mat-icon-button type="button" class="edit-close" aria-label="Close" mat-dialog-close [disabled]="closeDisabled()">
        <span class="material-symbols-rounded" aria-hidden="true">close</span>
      </button>
    }
    <ng-template #body>
      <div class="edit-columns">
        <div class="edit-fields"><ng-content /></div>
        <div class="edit-map"><ng-content select="[editMap]" /></div>
      </div>
    </ng-template>
  `,
  styles: `
    :host {
      position: relative;
      display: flex;
      flex-direction: column;
      min-height: 0;
      max-height: inherit;
    }
    :host(.page) {
      padding: 0;
    }
    .edit-head {
      display: flex;
      align-items: center;
      gap: var(--space-3);
      padding: var(--space-4) var(--space-5);
      border-bottom: 1px solid var(--color-border-soft);
    }
    .edit-icon,
    .edit-thumb {
      flex: none;
      display: grid;
      place-items: center;
      width: 40px;
      height: 40px;
      border-radius: var(--radius-md);
      background: var(--color-primary-soft);
      color: var(--color-primary-text);
      font-size: var(--icon-md);
    }
    .edit-thumb {
      width: 56px;
      background: var(--color-surface-alt);
    }
    .edit-titles {
      flex: 1;
      min-width: 0;
    }
    .edit-title,
    .edit-title.mat-mdc-dialog-title {
      margin: 0;
      padding: 0;
      font-size: var(--text-h2);
      font-weight: 600;
      line-height: 1.3;
      color: var(--color-text);

      &::before {
        display: none;
      }
    }
    .edit-subtitle {
      margin: 2px 0 0;
      font-size: var(--text-caption);
      color: var(--color-text-muted);
    }
    .edit-close {
      position: absolute;
      top: var(--space-3);
      right: var(--space-3);
    }
    :host(:not(.page)) .edit-head {
      padding-right: calc(var(--space-5) + 40px);
    }
    .edit-body,
    .edit-body.mat-mdc-dialog-content {
      flex: 1;
      min-height: 0;
      padding: var(--space-4) var(--space-5);
      color: var(--color-text);
    }
    .edit-columns {
      display: grid;
      gap: var(--space-5);
    }
    .edit-columns:has(> .edit-map:not(:empty)) {
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    }
    .edit-map:empty {
      display: none;
    }
    .edit-actions {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: var(--space-2);
      padding: var(--space-3) var(--space-5);
      border-top: 1px solid var(--color-border-soft);
      background: var(--color-surface-alt);
    }
    .edit-actions:empty {
      display: none;
    }
    :host(.page) .edit-actions {
      position: sticky;
      bottom: 0;
      z-index: 2;
      border-end-start-radius: inherit;
      border-end-end-radius: inherit;
    }
    @media (max-width: 599px) {
      .edit-head,
      .edit-body,
      .edit-body.mat-mdc-dialog-content,
      .edit-actions {
        padding-inline: var(--space-4);
      }
      .edit-columns:has(> .edit-map:not(:empty)) {
        grid-template-columns: minmax(0, 1fr);
      }
      .edit-map {
        order: -1;
      }
    }
  `,
})
export class EditFrame {
  readonly icon = input('');
  /** Shows the machine's thumbnail in place of the icon. */
  readonly equipmentType = input<string | null>(null);
  readonly heading = input.required<string>();
  readonly subtitle = input('');
  /** Renders as a card on a form page instead of inside a dialog. */
  readonly page = input(false, { transform: booleanAttribute });
  /** Disables the header Close button, e.g. while a save that can't be undone is in flight. */
  readonly closeDisabled = input(false, { transform: booleanAttribute });
}
