import { Component } from '@angular/core';
import { MatTabsModule } from '@angular/material/tabs';

import { PageHeader } from '../../shared/page-header/page-header';
import { TodayBoard } from './today-board';
import { UsageLog } from './usage-log';

/** The operator's page: today's machines with their safety checks, and the hours and fuel history. */
@Component({
  selector: 'app-operations-page',
  imports: [MatTabsModule, PageHeader, TodayBoard, UsageLog],
  template: `
    <app-page-header title="Operations" subtitle="Daily safety checks, working hours and fuel" />
    <section class="operations">
      <mat-tab-group class="card-tabs" mat-stretch-tabs="false" mat-align-tabs="start" animationDuration="0ms">
        <mat-tab label="Today">
          <app-today-board />
        </mat-tab>
        <mat-tab label="Hours and fuel">
          <ng-template matTabContent>
            <app-usage-log />
          </ng-template>
        </mat-tab>
      </mat-tab-group>
    </section>
  `,
  styles: `
    // The tabs sit on the page; under them come the toolbar and the cards.
    .operations > .card-tabs > ::ng-deep .mat-mdc-tab-body-wrapper {
      padding-top: var(--space-3);
    }
    app-usage-log {
      display: block;
    }
  `,
})
export class OperationsPage {}
