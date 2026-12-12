import { MatDialogConfig } from '@angular/material/dialog';

/** Dialog settings shared by every edit dialog: one width per layout, full screen on phones. */
export function editDialogConfig<D>(data: D, wide: boolean): MatDialogConfig<D> {
  return {
    data,
    width: wide ? '920px' : '560px',
    maxWidth: '100vw',
    panelClass: 'edit-dialog-panel',
    autoFocus: 'first-tabbable',
  };
}
