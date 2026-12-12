import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { afterNextRender, Component, computed, DestroyRef, ElementRef, inject, Injector, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { finalize } from 'rxjs';

import { AsyncButton } from '../../shared/async-button/async-button';
import { EditFrame } from '../../shared/edit-frame/edit-frame';
import { HoldToConfirm } from '../../shared/hold-to-confirm/hold-to-confirm';
import { Equipment } from '../equipment/equipment.models';
import { ChecklistRead } from './operations.models';
import { OperationsService } from './operations.service';
import { localToday } from './today-status';

/** The daily safety checklist. Names and critical flags are stored with each answer: never rename. */
export const CHECKLIST_ITEMS: readonly { name: string; critical: boolean }[] = [
  { name: 'Brakes', critical: true },
  { name: 'Lights and indicators', critical: true },
  { name: 'Fluid or hydraulic leaks', critical: true },
  { name: 'Tires or tracks', critical: true },
  { name: 'Horn and warning signals', critical: false },
  { name: 'Mirrors and visibility', critical: false },
];

export interface ChecklistDialogData {
  machine: Equipment;
  /** Today's latest checklist to show read-only, or null to start a new one. */
  view: ChecklistRead | null;
}

interface Answer {
  name: string;
  critical: boolean;
  ok: boolean | null;
}

const blank = (): Answer[] => CHECKLIST_ITEMS.map((item) => ({ ...item, ok: null }));

/**
 * A machine's safety check in the edit frame. Every critical answer is held to confirm, and a
 * checklist that will block the machine is held to submit; other answers are a single tap.
 * Closes with the saved checklist.
 */
@Component({
  selector: 'app-checklist-dialog',
  imports: [AsyncButton, DatePipe, EditFrame, HoldToConfirm, MatButtonModule, NgTemplateOutlet],
  templateUrl: './checklist-dialog.html',
  styleUrl: './checklist-dialog.scss',
})
export class ChecklistDialog {
  protected readonly data = inject<ChecklistDialogData>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject<MatDialogRef<ChecklistDialog, ChecklistRead>>(MatDialogRef);
  private readonly api = inject(OperationsService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected readonly today = localToday();
  /** 'view' shows today's saved checklist read-only; 'answer' takes a new one. */
  protected readonly mode = signal<'answer' | 'view'>(this.data.view ? 'view' : 'answer');
  protected readonly answers = signal<Answer[]>(
    this.data.view
      ? CHECKLIST_ITEMS.map((item) => ({
          ...item,
          ok: this.data.view?.items.find((saved) => saved.name === item.name)?.ok ?? null,
        }))
      : blank(),
  );
  protected readonly saving = signal(false);
  protected readonly saveFailed = signal(false);
  protected readonly critical = computed(() => this.answers().filter((item) => item.critical));
  protected readonly other = computed(() => this.answers().filter((item) => !item.critical));
  protected readonly answered = computed(() => this.answers().filter((item) => item.ok !== null).length);
  protected readonly complete = computed(() => this.answered() === this.answers().length);
  protected readonly failures = computed(() =>
    this.answers()
      .filter((item) => item.critical && item.ok === false)
      .map((item) => item.name),
  );

  /** Starts a fresh checklist for the same machine, e.g. after a repair. */
  protected checkAgain(): void {
    this.answers.set(blank());
    this.mode.set('answer');
    // The button that had focus is gone: start the operator on the first answer.
    afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>('.answer')?.focus(), {
      injector: this.injector,
    });
  }

  protected setAnswer(name: string, ok: boolean): void {
    if (this.saving() || this.mode() === 'view') return;
    this.answers.update((items) => items.map((item) => (item.name === name ? { ...item, ok } : item)));
  }

  protected submit(): void {
    if (this.saving() || !this.complete()) return;
    this.saving.set(true);
    this.saveFailed.set(false);
    // Closing mid-save would lose the result while the machine may already be blocked.
    this.dialogRef.disableClose = true;
    this.api
      .createChecklist({
        equipment_id: this.data.machine.id,
        // Today when it is submitted: a checklist left open past midnight belongs to the new day.
        date: localToday(),
        items: this.answers().map(({ name, ok, critical }) => ({ name, ok: ok === true, critical })),
      })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.saving.set(false);
          this.dialogRef.disableClose = false;
        }),
      )
      .subscribe({
        next: (checklist) => this.dialogRef.close(checklist),
        // The error interceptor reports the failure; the answers stay for a retry.
        error: () => this.saveFailed.set(true),
      });
  }
}
