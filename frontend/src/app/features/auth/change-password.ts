import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { toApiError } from '../../core/api/api';
import { AuthService } from '../../core/auth/auth.service';
import { homeFor } from '../../core/auth/guards';
import { APP_NAME, PASSWORD_RULES } from '../../core/config';
import { ToastService } from '../../core/ui/toast.service';
import { ButtonDirective } from '../../shared/components/button';
import { Card } from '../../shared/components/card';
import { Icon } from '../../shared/components/icon';
import { IconDisc } from '../../shared/components/icon-disc';
import { Logo } from '../../shared/components/logo';
import { Pill } from '../../shared/components/pill';

function strong(c: AbstractControl): ValidationErrors | null {
  const v = String(c.value ?? '');
  return v.length >= PASSWORD_RULES.minLength && /[A-Za-z]/.test(v) && /\d/.test(v) ? null : { weak: true };
}

@Component({
  selector: 'app-change-password',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, ButtonDirective, Card, Icon, IconDisc, Logo, Pill],
  template: `
    <div class="wrap">
      <div class="brand"><app-logo [size]="34" /><span>{{ appName }}</span></div>
      <app-card padding="lg" class="box">
        <div class="head">
          <app-icon-disc name="lock" [size]="84" />
          <div>
            <app-pill tone="label">{{ forced() ? 'Temporary password' : 'Security' }}</app-pill>
            <h1>{{ forced() ? 'Choose your own password' : 'Change your password' }}</h1>
          </div>
        </div>
        @if (forced()) {
          <p class="muted lede">
            You signed in with a temporary password set by your practice administrator. Replace it with a password
            only you know before you open any patient file.
          </p>
        }

        <form [formGroup]="form" (ngSubmit)="submit()" novalidate class="form">
          @if (error()) {
            <div class="banner banner-warn" role="alert"><app-icon name="alert" [size]="18" /><strong>{{ error() }}</strong></div>
          }
          <div class="field">
            <label for="cur">{{ forced() ? 'Temporary password' : 'Current password' }}</label>
            <input id="cur" class="input" [type]="show() ? 'text' : 'password'" formControlName="current" autocomplete="current-password"
                   [attr.aria-invalid]="invalid('current')" [attr.aria-describedby]="invalid('current') ? 'cur-err' : null" />
            @if (invalid('current')) { <p class="field-error" id="cur-err"><app-icon name="alert" [size]="15" /> Enter your current password.</p> }
          </div>
          <div class="field">
            <label for="new">New password</label>
            <div class="input-wrap">
              <input id="new" class="input" [type]="show() ? 'text' : 'password'" formControlName="next" autocomplete="new-password"
                     aria-describedby="rules" [attr.aria-invalid]="invalid('next')" />
              <button type="button" class="input-action" (click)="show.set(!show())" [attr.aria-pressed]="show()"
                      [attr.aria-label]="show() ? 'Hide passwords' : 'Show passwords'">
                <app-icon [name]="show() ? 'eye-off' : 'eye'" [size]="19" />
              </button>
            </div>
            <ul class="rules" id="rules" aria-label="Password rules">
              @for (r of rules(); track r.label) {
                <li [class.ok]="r.ok"><app-icon [name]="r.ok ? 'check' : 'close'" [size]="14" [stroke]="2.6" />
                  {{ r.label }}<span class="sr-only">{{ r.ok ? ' — done' : ' — not yet' }}</span></li>
              }
            </ul>
          </div>
          <div class="field">
            <label for="confirm">Repeat the new password</label>
            <input id="confirm" class="input" [type]="show() ? 'text' : 'password'" formControlName="confirm" autocomplete="new-password"
                   [attr.aria-invalid]="mismatch()" [attr.aria-describedby]="mismatch() ? 'confirm-err' : null" />
            @if (mismatch()) { <p class="field-error" id="confirm-err"><app-icon name="alert" [size]="15" /> The two passwords don’t match.</p> }
          </div>
          <div class="actions">
            @if (forced()) {
              <button appButton variant="ghost" type="button" (click)="auth.signOut('manual')">Sign out</button>
            } @else {
              <button appButton variant="ghost" type="button" (click)="back()">Cancel</button>
            }
            <button appButton type="submit" [disabled]="busy()">
              @if (busy()) { <span class="btn-spinner" aria-hidden="true"></span> Saving… } @else { Save password }
            </button>
          </div>
          <p class="small muted">Saving signs you out of every other device.</p>
        </form>
      </app-card>
    </div>
  `,
  styles: `
    .wrap { min-height: 100vh; display: flex; flex-direction: column; align-items: center; padding: 28px 20px 48px; gap: 36px; }
    .brand { align-self: flex-start; display: inline-flex; align-items: center; gap: 10px; font-weight: 800; font-size: 21px; color: var(--primary); }
    .box { width: min(520px, 100%); }
    .head { display: flex; align-items: center; gap: 18px; margin-bottom: 14px; }
    .head h1 { font-size: 26px; margin-top: 8px; }
    .lede { margin-bottom: 8px; }
    .form { display: flex; flex-direction: column; gap: 18px; margin-top: 14px; }
    .rules { list-style: none; margin: 4px 0 0; padding: 0; display: flex; flex-wrap: wrap; gap: 6px 14px; font-size: var(--fs-small); color: var(--muted); }
    .rules li { display: inline-flex; align-items: center; gap: 5px; }
    .rules li.ok { color: var(--success-fg); font-weight: 700; }
    .actions { display: flex; justify-content: flex-end; gap: 10px; }
  `,
})
export class ChangePassword {
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly fb = inject(FormBuilder);
  protected readonly appName = APP_NAME;

  protected readonly forced = computed(() => !!this.auth.user()?.mustChangePassword);
  protected readonly form = this.fb.nonNullable.group({
    current: ['', Validators.required],
    next: ['', [Validators.required, strong]],
    confirm: ['', Validators.required],
  });
  private readonly values = toSignal(this.form.valueChanges, { initialValue: this.form.getRawValue() });
  protected readonly submitted = signal(false);
  protected readonly busy = signal(false);
  protected readonly show = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly rules = computed(() => {
    const v = this.values().next ?? '';
    const cur = this.values().current ?? '';
    return [
      { label: `At least ${PASSWORD_RULES.minLength} characters`, ok: v.length >= PASSWORD_RULES.minLength },
      { label: 'Letters and numbers', ok: /[A-Za-z]/.test(v) && /\d/.test(v) },
      { label: 'Different from the current one', ok: v.length > 0 && v !== cur },
    ];
  });
  protected readonly mismatch = computed(() => {
    const v = this.values();
    return (this.submitted() || !!v.confirm) && !!v.confirm && v.confirm !== v.next;
  });

  protected invalid(name: 'current' | 'next'): boolean {
    const c = this.form.controls[name];
    return c.invalid && (c.touched || this.submitted());
  }

  protected back(): void {
    history.length > 1 ? history.back() : this.router.navigateByUrl(homeFor(this.auth.role()));
  }

  protected async submit(): Promise<void> {
    this.submitted.set(true);
    this.error.set(null);
    const v = this.form.getRawValue();
    if (this.form.invalid || v.confirm !== v.next || v.next === v.current) {
      if (v.next === v.current && v.next) this.error.set('Choose a password different from the current one.');
      return;
    }
    this.busy.set(true);
    try {
      await this.auth.changePassword(v.current, v.next);
      this.toast.show('Password saved. Other devices were signed out.');
      await this.router.navigateByUrl(homeFor(this.auth.role()));
    } catch (e) {
      this.error.set(toApiError(e).message);
    } finally {
      this.busy.set(false);
    }
  }
}
