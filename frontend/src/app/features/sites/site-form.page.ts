import { Component, DestroyRef, inject, signal, ElementRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, ValidatorFn, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { ErrorStateMatcher } from '@angular/material/core';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

import { asConflict } from '../../core/api-error';
import { NotificationService } from '../../core/notification.service';
import { EditFrame } from '../../shared/edit-frame/edit-frame';
import { LocationPicker, PickedPoint } from '../../shared/location-picker/location-picker';
import { PageHeader } from '../../shared/page-header/page-header';
import {
  coordinatePair,
  latitudeValidators,
  longitudeValidators,
} from '../locations/coordinate-validators';
import { Site, SiteCreate } from './sites.models';
import { SitesService } from './sites.service';
import { AsyncButton } from '../../shared/async-button/async-button';
import { Skeleton } from '../../shared/skeleton/skeleton';
import { shakeInvalid } from '../../shared/motion/shake';

const nonBlank = Validators.pattern(/\S/);
const dateFormat = Validators.pattern(/^\d{4}-\d{2}-\d{2}$/);

const dateOrder: ValidatorFn = (group) => {
  const start: string | undefined = group.get('start_date')?.value;
  const end: string | undefined = group.get('end_date')?.value;
  return start && end && end < start ? { dateOrder: true } : null;
};

@Component({
  selector: 'app-site-form-page',
  imports: [AsyncButton, Skeleton, 
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    PageHeader,
    EditFrame,
    LocationPicker,
    ReactiveFormsModule,
    RouterLink,
  ],
  templateUrl: './site-form.page.html',
  styles: `
    .form-error {
      margin: var(--space-4) 0 0;
      color: var(--color-danger);
    }
  `,
})
export class SiteFormPage {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly service = inject(SitesService);
  private readonly notifications = inject(NotificationService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly fb = inject(FormBuilder);
  private original: Site | null = null;

  protected readonly id = inject(ActivatedRoute).snapshot.paramMap.get('id');
  protected readonly loading = signal(false);
  protected readonly failed = signal(false);
  protected readonly saving = signal(false);
  protected readonly saveError = signal('');
  protected readonly form = this.fb.group(
    {
      name: this.fb.nonNullable.control('', [
        Validators.required,
        nonBlank,
        Validators.maxLength(200),
      ]),
      address: this.fb.nonNullable.control('', [
        Validators.required,
        nonBlank,
        Validators.maxLength(500),
      ]),
      budget: this.fb.control<number | null>(null, [
        Validators.required,
        Validators.pattern(/^\d{1,12}(\.\d{1,2})?$/),
      ]),
      start_date: this.fb.nonNullable.control('', [Validators.required, dateFormat]),
      end_date: this.fb.nonNullable.control('', [Validators.required, dateFormat]),
      lat: this.fb.control<number | null>(null, latitudeValidators),
      lng: this.fb.control<number | null>(null, longitudeValidators),
    },
    {
      validators: [
        dateOrder,
        coordinatePair,
        (group) =>
          this.original?.lat != null &&
          (group.get('lat')?.value === null || group.get('lng')?.value === null)
            ? { coordinatesRequired: true }
            : null,
      ],
    },
  );
  protected readonly coordinateMatcher: ErrorStateMatcher = {
    isErrorState: (control, parent) =>
      Boolean(
        (control?.invalid ||
          this.form.hasError('coordinatePair') ||
          this.form.hasError('coordinatesRequired')) &&
        (control?.touched || parent?.submitted),
      ),
  };
  protected readonly endDateMatcher: ErrorStateMatcher = {
    isErrorState: (control, parent) =>
      Boolean(
        (control?.invalid || this.form.hasError('dateOrder')) &&
        (control?.touched || parent?.submitted),
      ),
  };

  constructor() {
    this.load();
  }

  protected load(): void {
    if (!this.id) return;
    this.loading.set(true);
    this.failed.set(false);
    this.service
      .get(this.id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false)),
      )
      .subscribe({
        next: (site) => {
          this.original = site;
          this.form.reset({ ...site, lat: site.lat ?? null, lng: site.lng ?? null });
        },
        error: () => this.failed.set(true),
      });
  }

  protected place(point: PickedPoint): void {
    this.form.patchValue({ lat: point.lat, lng: point.lng });
    this.form.controls.lat.markAsTouched();
    this.form.controls.lng.markAsTouched();
  }

  protected save(): void {
    if (this.saving()) return;
    this.form.markAllAsTouched();
    const values = this.form.getRawValue();
    if (this.form.invalid || values.budget === null) {
      shakeInvalid(this.host.nativeElement);
      return;
    }

    const { lat, lng, ...fields } = values;
    const body: SiteCreate = {
      ...fields,
      name: values.name.trim(),
      address: values.address.trim(),
      budget: values.budget,
      ...(lat !== null && lng !== null ? { lat, lng } : {}),
    };
    const original = this.original;
    const changed = Object.fromEntries(
      Object.entries(body).filter(
        ([key, value]) => !original || original[key as keyof SiteCreate] !== value,
      ),
    );
    if (lat !== null && lng !== null && ('lat' in changed || 'lng' in changed)) {
      changed['lat'] = lat;
      changed['lng'] = lng;
    }
    if (this.id && !Object.keys(changed).length) {
      void this.router.navigate(['/sites', this.id]);
      return;
    }

    this.saving.set(true);
    this.saveError.set('');
    const request = this.id ? this.service.update(this.id, changed) : this.service.create(body);
    request
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (site) => {
          this.notifications.success(this.id ? 'Site saved' : 'Site added');
          void this.router.navigate(['/sites', site.id]);
        },
        error: (error: unknown) => {
          this.saveError.set(asConflict(error)?.detail ?? 'Changes could not be saved.');
        },
      });
  }
}
