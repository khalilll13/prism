import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { environment } from '../../../environments/environment';
import { toApiError } from '../../core/api/api';
import { AuthService } from '../../core/auth/auth.service';
import { homeFor } from '../../core/auth/guards';
import { APP_NAME, DECISION_SUPPORT_LABEL, SESSION } from '../../core/config';
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from '../../core/mock/mock-seed';
import { DISEASE_ILLUSTRATION, DISEASE_LABEL } from '../../core/ui/illustrations';
import { DISEASES } from '../../core/config';
import { ButtonDirective } from '../../shared/components/button';
import { Icon } from '../../shared/components/icon';
import { IconDisc } from '../../shared/components/icon-disc';
import { Logo } from '../../shared/components/logo';
import { Pill } from '../../shared/components/pill';
import { ThemeToggle } from '../../shared/components/theme-toggle';

@Component({
  selector: 'app-sign-in',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, ButtonDirective, Icon, IconDisc, Logo, Pill, ThemeToggle],
  templateUrl: './sign-in.html',
  styleUrl: './sign-in.scss',
})
export class SignIn {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly fb = inject(FormBuilder);

  protected readonly appName = APP_NAME;
  protected readonly disclaimer = DECISION_SUPPORT_LABEL;
  protected readonly showDemo = environment.useMockApi;
  protected readonly demoAccounts = DEMO_ACCOUNTS;
  protected readonly demoPassword = DEMO_PASSWORD;
  protected readonly organs = DISEASES.map((d) => ({ d, art: DISEASE_ILLUSTRATION[d], label: DISEASE_LABEL[d] }));

  protected readonly form = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required],
  });
  protected readonly submitted = signal(false);
  protected readonly busy = signal(false);
  protected readonly showPassword = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly attemptsLeft = signal<number | null>(null);
  private readonly lockedUntil = signal<number | null>(null);
  private readonly now = signal(Date.now());

  protected readonly lockSeconds = computed(() => {
    const t = this.lockedUntil();
    return t ? Math.max(0, Math.ceil((t - this.now()) / 1000)) : 0;
  });
  protected readonly lockLabel = computed(() => {
    const s = this.lockSeconds();
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  });

  protected readonly reasonBanner = computed(() => {
    switch (this.auth.lastSignOutReason()) {
      case 'idle':
        return `You were signed out after ${SESSION.idleMinutes} minutes without activity.`;
      case 'revoked':
        return 'This session was signed out from another device or by an administrator.';
      case 'expired':
        return 'Your session ended. Please sign in again.';
      default:
        return null;
    }
  });

  constructor() {
    const tick = setInterval(() => {
      this.now.set(Date.now());
      if (this.lockedUntil() && this.lockSeconds() === 0) this.lockedUntil.set(null);
    }, 1000);
    inject(DestroyRef).onDestroy(() => clearInterval(tick));
  }

  protected invalid(name: 'email' | 'password'): boolean {
    const c = this.form.controls[name];
    return c.invalid && (c.touched || this.submitted());
  }

  protected fillDemo(email: string): void {
    this.form.setValue({ email, password: this.demoPassword });
    this.error.set(null);
  }

  protected async submit(): Promise<void> {
    this.submitted.set(true);
    this.error.set(null);
    if (this.form.invalid || this.lockSeconds() > 0) {
      this.focusFirstInvalid();
      return;
    }
    this.busy.set(true);
    try {
      const { email, password } = this.form.getRawValue();
      const user = await this.auth.signIn(email, password);
      const returnUrl = this.route.snapshot.queryParamMap.get('returnUrl');
      const safe = returnUrl && returnUrl.startsWith('/') && !returnUrl.startsWith('//') ? returnUrl : null;
      const target = user.mustChangePassword
        ? '/change-password'
        : safe && (user.role === 'admin') === safe.startsWith('/admin')
          ? safe
          : homeFor(user.role);
      await this.router.navigateByUrl(target);
    } catch (e) {
      const err = toApiError(e);
      if (err.code === 'account_locked' && typeof err.details?.['retryAt'] === 'string') {
        this.lockedUntil.set(new Date(err.details['retryAt'] as string).getTime());
        this.attemptsLeft.set(null);
        this.error.set(err.message);
      } else if (err.code === 'invalid_credentials') {
        const left = err.details?.['attemptsLeft'];
        this.attemptsLeft.set(typeof left === 'number' ? left : null);
        this.error.set(err.message);
        this.form.controls.password.reset();
        this.submitted.set(false); // don't flag the emptied field as an error
        queueMicrotask(() => document.getElementById('password')?.focus());
      } else {
        this.attemptsLeft.set(null);
        this.error.set(err.message);
      }
    } finally {
      this.busy.set(false);
    }
  }

  private focusFirstInvalid(): void {
    const el = document.querySelector<HTMLInputElement>('.signin-form [aria-invalid="true"]');
    el?.focus();
  }
}
