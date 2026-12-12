import { Signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { debounceTime, distinctUntilChanged } from 'rxjs';

/** Search inputs wait this long after the last keystroke before filtering (STYLE_GUIDE §6.7). */
export const SEARCH_DEBOUNCE_MS = 250;

/** A read-only copy of `source` that follows it only once typing pauses. Call in an injection context. */
export function debounced<T>(source: Signal<T>, ms = SEARCH_DEBOUNCE_MS): Signal<T> {
  return toSignal(toObservable(source).pipe(debounceTime(ms), distinctUntilChanged()), {
    initialValue: source(),
  });
}
