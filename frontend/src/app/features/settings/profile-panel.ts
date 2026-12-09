import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { toApiError } from '../../core/api/api';
import { Api } from '../../core/api/api.service';
import { AuthService } from '../../core/auth/auth.service';
import { ToastService } from '../../core/ui/toast.service';
import { ButtonDirective } from '../../shared/components/button';
import { Card } from '../../shared/components/card';
import { Icon } from '../../shared/components/icon';

@Component({
  selector: 'app-profile-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, ButtonDirective, Card, Icon],
  template: `
    <form [formGroup]="form" (ngSubmit)="save()" novalidate class="grid">
      <app-card>
        <h2 class="h">You</h2>
        <div class="grid-2">
          <div class="field"><label for="pf">First name</label><input id="pf" class="input" formControlName="firstName" [attr.aria-invalid]="bad('firstName')" /></div>
          <div class="field"><label for="pl">Last name</label><input id="pl" class="input" formControlName="lastName" [attr.aria-invalid]="bad('lastName')" /></div>
          <div class="field span-2"><label for="ps">Specialty</label><input id="ps" class="input" formControlName="specialty" /></div>
        </div>
        <h2 class="h top">Practice</h2>
        <p class="small muted hint">Shown at the top of referral letters, lab requests and visit summaries.</p>
        <div class="stack">
          <div class="field"><label for="pn">Practice name</label><input id="pn" class="input" formControlName="practiceName" /></div>
          <div class="field"><label for="pa">Practice address</label><textarea id="pa" class="input" rows="2" formControlName="practiceAddress"></textarea></div>
        </div>
      </app-card>

      <app-card>
        <h2 class="h">Signature <span class="small muted">(optional)</span></h2>
        <p class="small muted hint">Printed under your name on letters. PNG or JPEG, up to 300 KB.</p>
        <div class="sig">
          @if (signature()) { <img [src]="signature()" alt="Your signature" /> } @else { <span class="muted small">No signature yet</span> }
        </div>
        <div class="row-gap">
          <label appButton variant="secondary" size="sm" class="upload" tabindex="0" (keydown.enter)="fileInput.click()" (keydown.space)="fileInput.click()">
            {{ signature() ? 'Replace' : 'Upload' }}
            <input #fileInput type="file" accept="image/png,image/jpeg" (change)="onFile($event)" class="sr-only" tabindex="-1" />
          </label>
          @if (signature()) { <button appButton variant="ghost" size="sm" type="button" (click)="signature.set(null); dirty.set(true)">Remove</button> }
        </div>
        @if (fileError()) { <p class="field-error"><app-icon name="alert" [size]="15" /> {{ fileError() }}</p> }

        <div class="acts">
          <button appButton type="submit" [disabled]="busy()">
            @if (busy()) { <span class="btn-spinner" aria-hidden="true"></span> Saving… } @else { Save profile }
          </button>
        </div>
      </app-card>
    </form>
  `,
  styles: `
    .grid { display: grid; grid-template-columns: 1.4fr 1fr; gap: 20px; align-items: start; }
    .h { font-size: 17px; margin-bottom: 14px; }
    .h.top { margin-top: 24px; margin-bottom: 4px; }
    .hint { margin-bottom: 12px; }
    .sig { display: grid; place-items: center; min-height: 110px; border-radius: 16px; background: var(--surface); margin-bottom: 12px; padding: 12px; }
    .sig img { max-height: 90px; background: #fff; border-radius: 8px; padding: 4px; }
    .upload { cursor: pointer; }
    .acts { display: flex; justify-content: flex-end; margin-top: 24px; }
    @media (max-width: 900px) { .grid { grid-template-columns: 1fr; } }
  `,
})
export class ProfilePanel {
  private readonly api = inject(Api);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly u = this.auth.user()!;
  protected readonly form = inject(FormBuilder).nonNullable.group({
    firstName: [this.u.firstName, Validators.required],
    lastName: [this.u.lastName, Validators.required],
    specialty: [this.u.specialty],
    practiceName: [this.u.practiceName],
    practiceAddress: [this.u.practiceAddress],
  });
  protected readonly signature = signal<string | null>(this.u.signatureDataUrl);
  protected readonly dirty = signal(false);
  protected readonly busy = signal(false);
  protected readonly fileError = signal<string | null>(null);
  protected readonly submitted = signal(false);

  protected bad(k: 'firstName' | 'lastName'): boolean {
    return this.form.controls[k].invalid && (this.form.controls[k].touched || this.submitted());
  }

  protected onFile(e: Event): void {
    const f = (e.target as HTMLInputElement).files?.[0];
    this.fileError.set(null);
    if (!f) return;
    if (!['image/png', 'image/jpeg'].includes(f.type)) return void this.fileError.set('Use a PNG or JPEG image.');
    if (f.size > 300_000) return void this.fileError.set('The image is larger than 300 KB.');
    const r = new FileReader();
    r.onload = () => {
      this.signature.set(String(r.result));
      this.dirty.set(true);
    };
    r.readAsDataURL(f);
  }

  protected async save(): Promise<void> {
    this.submitted.set(true);
    if (this.form.invalid) return;
    this.busy.set(true);
    try {
      const user = await this.api.updateMe({ ...this.form.getRawValue(), signatureDataUrl: this.signature() });
      this.auth.patchUser(user);
      this.toast.show('Profile saved.');
    } catch (e) {
      this.toast.show(toApiError(e).message, 'error');
    } finally {
      this.busy.set(false);
    }
  }
}
