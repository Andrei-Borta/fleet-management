import { Component } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { RouterLink } from '@angular/router';

import { PageHeader } from '../../shared/page-header/page-header';
import { MaintenanceBoard } from './maintenance-board';
import { ServiceDueSoon } from './service-due-soon';

@Component({
  selector: 'app-maintenance-page',
  imports: [MaintenanceBoard, MatButtonModule, PageHeader, RouterLink, ServiceDueSoon],
  template: `
    <app-page-header title="Maintenance" subtitle="Defects, interventions, parts and costs">
      <a mat-flat-button routerLink="/maintenance/report"
        ><span class="material-symbols-rounded" matButtonIcon aria-hidden="true">report</span>Report
        defect</a
      >
    </app-page-header>
    <div class="maintenance-grid">
      <app-service-due-soon #due (revisionsPlanned)="board.load(true)" />
      <app-maintenance-board #board (statusChanged)="due.load()" />
    </div>
  `,
  styles: `
    .maintenance-grid {
      display: grid;
      grid-template-columns: repeat(12, minmax(0, 1fr));
      gap: var(--space-3);
      align-items: stretch;
    }
    app-service-due-soon {
      grid-column: span 7;
    }
    @media (max-width: 1100px) {
      app-service-due-soon {
        grid-column: 1 / -1;
      }
    }
  `,
})
export class MaintenancePage {}
