import { DestroyRef, Directive, effect, inject, input, output, signal } from '@angular/core';
import { MatMenuItem } from '@angular/material/menu';
import { MatTooltip } from '@angular/material/tooltip';

/** How long a destructive action has to be held. */
export const HOLD_MS = 1000;

/**
 * Hold to confirm for destructive buttons (STYLE_GUIDE §6.7), instead of a confirm dialog.
 * The button fills while held with a pointer, Enter or Space; `confirmed` fires when it is full.
 * Letting go early cancels, and a plain click only shows the hint.
 */
@Directive({
  selector: 'button[appHoldToConfirm]',
  host: {
    class: 'hold-confirm',
    '[class.holding]': 'holding()',
    '[style.--hold-ms]': "holdMs() + 'ms'",
    '[attr.aria-description]': 'hint()',
    '[attr.title]': 'tooltip ? null : hint()',
    '(pointerdown)': 'start($event)',
    '(pointerup)': 'cancel()',
    '(pointerleave)': 'cancel()',
    '(pointercancel)': 'cancel()',
    '(keydown)': 'key($event, true)',
    '(keyup)': 'key($event, false)',
    '(blur)': 'cancel()',
    '(contextmenu)': '$event.preventDefault()',
    '(click)': 'swallow($event)',
  },
})
export class HoldToConfirm {
  /** Spoken and shown as a tooltip: "Hold to delete". */
  readonly hint = input('Hold to confirm');
  readonly holdMs = input(HOLD_MS);
  readonly confirmed = output<void>();

  protected readonly holding = signal(false);
  /** Set when the button is a menu item: the menu closes once the hold confirms. */
  private readonly menuItem = inject(MatMenuItem, { optional: true, self: true });
  /** A matTooltip on the button shows the hint instead of the native title, and pops up on a plain click. */
  protected readonly tooltip = inject(MatTooltip, { optional: true, self: true });
  private timer?: ReturnType<typeof setTimeout>;

  constructor() {
    effect(() => {
      if (this.tooltip) this.tooltip.message = this.hint();
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }

  protected start(event: PointerEvent): void {
    if (event.button !== 0 || this.holding()) return;
    (event.target as Element).releasePointerCapture?.(event.pointerId);
    this.begin();
  }

  protected key(event: KeyboardEvent, down: boolean): void {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    // The button must not run a click from the key: only the hold counts.
    event.preventDefault();
    if (!down) this.cancel();
    else if (!event.repeat) this.begin();
  }

  /** A click is not a confirmation: keep it from submitting a form or closing a menu. */
  protected swallow(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.tooltip?.show();
  }

  protected cancel(): void {
    clearTimeout(this.timer);
    this.holding.set(false);
  }

  private begin(): void {
    this.holding.set(true);
    this.timer = setTimeout(() => {
      this.holding.set(false);
      this.confirmed.emit();
      this.menuItem?._parentMenu?.close.emit('click');
    }, this.holdMs());
  }
}
