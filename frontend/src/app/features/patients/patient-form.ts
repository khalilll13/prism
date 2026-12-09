import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { toApiError } from '../../core/api/api';
import { Api } from '../../core/api/api.service';
import { ageAt } from '../../core/clinical/derived';
import { ToastService } from '../../core/ui/toast.service';
import { ButtonDirective } from '../../shared/components/button';
import { Card } from '../../shared/components/card';
import { Icon } from '../../shared/components/icon';
import { IconDisc } from '../../shared/components/icon-disc';
import { ErrorState, PageHeader, Skeleton } from '../../shared/components/states';

function pastDate(c: AbstractControl): ValidationErrors | null {
  const v = c.value as string;
  if (!v) return null;
  const d = new Date(v + 'T00:00:00');
  if (isNaN(d.getTime())) return { date: true };
  if (d > new Date()) return { future: true };
  if (ageAt(v) > 120) return { tooOld: true };
  return null;
}

@Component({
  selector: 'app-patient-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, RouterLink, ButtonDirective, Card, Icon, IconDisc, ErrorState, PageHeader, Skeleton],
  template: `
    <div class="page narrow">
      <a class="back-link" [routerLink]="id() ? ['/patients', id()] : '/patients'"><app-icon name="arrow-left" [size]="16" /> {{ id() ? 'Back to the patient file' : 'Back to patients' }}</a>
      <app-page-header [label]="id() ? 'Edit patient' : 'New patient'" [title]="id() ? 'Edit ' + (fileNumber() || 'patient') : 'Add a patient'"
                       [subtitle]="id() ? null : 'The file number is given automatically.'">
        <app-icon-disc before name="dataset-stack" [size]="72" />
      </app-page-header>

      @if (loadError()) {
        <app-error title="We couldn’t load this patient." [message]="loadError()!" (retry)="load()" />
      } @else if (loading()) {
        <app-skeleton [rows]="3" [height]="160" />
      } @else {
        <form [formGroup]="form" (ngSubmit)="save()" novalidate class="stack">
          @if (saveError()) {
            <div class="banner banner-warn" role="alert"><app-icon name="alert" [size]="18" /><strong>{{ saveError() }}</strong></div>
          }
          <app-card>
            <h2 class="sec">Identity</h2>
            <div class="grid-2">
              <div class="field">
                <label for="fn">First name <span aria-hidden="true">*</span></label>
                <input id="fn" class="input" formControlName="firstName" autocomplete="off" [attr.aria-invalid]="bad('firstName')" aria-required="true" />
                @if (bad('firstName')) { <p class="field-error"><app-icon name="alert" [size]="15" /> Enter the first name.</p> }
              </div>
              <div class="field">
                <label for="ln">Last name <span aria-hidden="true">*</span></label>
                <input id="ln" class="input" formControlName="lastName" autocomplete="off" [attr.aria-invalid]="bad('lastName')" aria-required="true" />
                @if (bad('lastName')) { <p class="field-error"><app-icon name="alert" [size]="15" /> Enter the last name.</p> }
              </div>
              <div class="field">
                <label for="dob">Date of birth <span aria-hidden="true">*</span></label>
                <input id="dob" class="input" type="date" formControlName="dateOfBirth" [max]="today" [attr.aria-invalid]="bad('dateOfBirth')"
                       aria-required="true" aria-describedby="dob-hint" />
                @if (bad('dateOfBirth')) {
                  <p class="field-error"><app-icon name="alert" [size]="15" /> {{ dobError() }}</p>
                } @else {
                  <span class="field-hint" id="dob-hint">{{ age() !== null ? age() + ' years old' : 'Age is computed from the date' }}</span>
                }
              </div>
              <div class="field">
                <span class="field-label" id="sex-l">Sex <span aria-hidden="true">*</span></span>
                <div class="seg-choice" role="radiogroup" aria-labelledby="sex-l" aria-required="true">
                  @for (o of [['female', 'Female'], ['male', 'Male']]; track o[0]) {
                    <button type="button" role="radio" [attr.aria-checked]="form.controls.sex.value === o[0]" (click)="form.controls.sex.setValue(o[0])">{{ o[1] }}</button>
                  }
                </div>
                @if (bad('sex')) { <p class="field-error"><app-icon name="alert" [size]="15" /> Choose the sex.</p> }
              </div>
            </div>
          </app-card>

          <app-card>
            <h2 class="sec">Contact</h2>
            <div class="grid-2">
              <div class="field"><label for="ph">Phone</label><input id="ph" class="input" type="tel" formControlName="phone" autocomplete="off" /></div>
              <div class="field">
                <label for="em">Email</label>
                <input id="em" class="input" type="email" formControlName="email" autocomplete="off" [attr.aria-invalid]="bad('email')" />
                @if (bad('email')) { <p class="field-error"><app-icon name="alert" [size]="15" /> This doesn’t look like an email address.</p> }
              </div>
              <div class="field span-2"><label for="ad">Address</label><input id="ad" class="input" formControlName="address" autocomplete="off" /></div>
            </div>
          </app-card>

          <app-card>
            <h2 class="sec">Medical background</h2>
            <div class="stack">
              <div class="field"><label for="al">Allergies</label><textarea id="al" class="input" formControlName="allergies" rows="2" placeholder="e.g. Penicillin"></textarea></div>
              <div class="field"><label for="fh">Family history</label><textarea id="fh" class="input" formControlName="familyHistory" rows="2" placeholder="e.g. Father: type 2 diabetes"></textarea></div>
              <div class="field"><label for="nt">Notes</label><textarea id="nt" class="input" formControlName="notes" rows="3"></textarea></div>
            </div>
          </app-card>

          <div class="actions">
            <a appButton variant="ghost" [routerLink]="id() ? ['/patients', id()] : '/patients'">Cancel</a>
            <button appButton type="submit" [disabled]="saving()">
              @if (saving()) { <span class="btn-spinner" aria-hidden="true"></span> Saving… } @else { {{ id() ? 'Save changes' : 'Create patient' }} }
            </button>
          </div>
        </form>
      }
    </div>
  `,
  styles: `
    .narrow { max-width: 860px; }
    .sec { font-size: 17px; margin-bottom: 16px; }
    .actions { display: flex; justify-content: flex-end; gap: 10px; }
  `,
})
export class PatientForm {
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  readonly id = input<string | undefined>(undefined);
  protected readonly today = new Date().toISOString().slice(0, 10);

  protected readonly form = inject(FormBuilder).nonNullable.group({
    firstName: ['', [Validators.required, Validators.maxLength(60)]],
    lastName: ['', [Validators.required, Validators.maxLength(60)]],
    dateOfBirth: ['', [Validators.required, pastDate]],
    sex: ['', Validators.required],
    phone: [''],
    email: ['', Validators.email],
    address: [''],
    allergies: [''],
    familyHistory: [''],
    notes: [''],
  });
  private readonly dob = toSignal(this.form.controls.dateOfBirth.valueChanges, { initialValue: '' });
  protected readonly age = computed(() => (this.dob() && !pastDate(this.form.controls.dateOfBirth) ? ageAt(this.dob()) : null));
  protected readonly submitted = signal(false);
  protected readonly saving = signal(false);
  protected readonly loading = signal(false);
  protected readonly loadError = signal<string | null>(null);
  protected readonly saveError = signal<string | null>(null);
  protected readonly fileNumber = signal('');

  ngOnInit(): void {
    if (this.id()) void this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.loadError.set(null);
    try {
      const p = await this.api.patient(this.id()!);
      this.fileNumber.set(p.fileNumber);
      this.form.patchValue(p);
    } catch (e) {
      this.loadError.set(toApiError(e).message);
    } finally {
      this.loading.set(false);
    }
  }

  protected bad(k: keyof typeof this.form.controls): boolean {
    const c = this.form.controls[k];
    return c.invalid && (c.touched || this.submitted());
  }
  protected dobError(): string {
    const e = this.form.controls.dateOfBirth.errors ?? {};
    return e['required'] ? 'Enter the date of birth.' : e['future'] ? 'The date of birth can’t be in the future.' : e['tooOld'] ? 'Check the year: that is over 120 years.' : 'Enter a valid date.';
  }

  async save(): Promise<void> {
    this.submitted.set(true);
    this.saveError.set(null);
    if (this.form.invalid) {
      document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
      return;
    }
    this.saving.set(true);
    try {
      const body = this.form.getRawValue() as never;
      const p = this.id() ? await this.api.updatePatient(this.id()!, body) : await this.api.createPatient(body);
      this.toast.show(this.id() ? 'Patient saved.' : `Patient created: ${p.fileNumber}.`);
      await this.router.navigate(['/patients', p.id]);
    } catch (e) {
      this.saveError.set(toApiError(e).message);
    } finally {
      this.saving.set(false);
    }
  }
}
