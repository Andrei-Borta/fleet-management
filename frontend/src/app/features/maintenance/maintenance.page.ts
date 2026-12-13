import { Component, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatTabsModule } from '@angular/material/tabs';
import { RouterLink } from '@angular/router';

import { PageHeader } from '../../shared/page-header/page-header';
import { MaintenanceHistory } from './maintenance-history';
import { MaintenanceWork } from './maintenance-work';

/** The mechanic's page: open defects and the work board, and the finished work. */
@Component({
  selector: 'app-maintenance-page',
  imports: [MaintenanceHistory, MaintenanceWork, MatButtonModule, MatTabsModule, PageHeader, RouterLink],
  template: `
    <app-page-header title="Maintenance" subtitle="Defects, interventions, parts and costs">
      <a mat-flat-button routerLink="/maintenance/report"
        ><span class="material-symbols-rounded" matButtonIcon aria-hidden="true">report</span>Report
        defect</a
      >
    </app-page-header>
    <section class="maintenance">
      <mat-tab-group
        class="card-tabs"
        mat-stretch-tabs="false"
        mat-align-tabs="start"
        animationDuration="0ms"
        [(selectedIndex)]="tab"
      >
        <mat-tab label="Work">
          <app-maintenance-work (showHistory)="tab.set(1)" />
        </mat-tab>
        <mat-tab label="History">
          <ng-template matTabContent>
            <app-maintenance-history />
          </ng-template>
        </mat-tab>
      </mat-tab-group>
    </section>
  `,
  styles: `
    // The tabs sit on the page; under them come the toolbar and the cards.
    .maintenance > .card-tabs > ::ng-deep .mat-mdc-tab-body-wrapper {
      padding-top: var(--space-3);
    }
  `,
})
export class MaintenancePage {
  protected readonly tab = signal(0);
}
