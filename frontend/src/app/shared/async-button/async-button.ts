import { DestroyRef, Directive, effect, inject, input, signal, untracked } from '@angular/core';

/** How long the check stays after a successful save. */
export const DONE_MS = 1200;

/**
 * Submit buttons that wait for the server (STYLE_GUIDE §6.7): while `appAsyncButton` is true the
 * label turns into a spinner; when it goes back to false without `asyncFailed`, a check shows briefly.
 * The button keeps its size and accessible name; aria-busy tells screen readers it is working.
 */
@Directive({
  selector: 'button[appAsyncButton]',
  host: {
    class: 'async-button',
    '[class.async-busy]': 'appAsyncButton()',
    '[class.async-done]': 'done()',
    '[attr.aria-busy]': 'appAsyncButton() || null',
  },
})
export class AsyncButton {
  readonly appAsyncButton = input(false);
  readonly asyncFailed = input(false);
  protected readonly done = signal(false);
  private timer?: ReturnType<typeof setTimeout>;
  private wasBusy = false;

  constructor() {
    effect(() => {
      const busy = this.appAsyncButton();
      const failed = this.asyncFailed();
      untracked(() => {
        if (busy) {
          clearTimeout(this.timer);
          this.done.set(false);
        } else if (this.wasBusy && !failed) {
          this.done.set(true);
          this.timer = setTimeout(() => this.done.set(false), DONE_MS);
        }
        this.wasBusy = busy;
      });
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }
}
