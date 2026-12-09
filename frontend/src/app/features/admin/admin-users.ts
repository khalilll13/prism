import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { toApiError } from '../../core/api/api';
import { AdminUser, Api } from '../../core/api/api.service';
import { AuthService } from '../../core/auth/auth.service';
import { ConfirmService } from '../../core/ui/confirm.service';
import { ToastService } from '../../core/ui/toast.service';
import { ButtonDirective } from '../../shared/components/button';
import { Card } from '../../shared/components/card';
import { Dialog } from '../../shared/components/dialog';
import { Icon } from '../../shared/components/icon';
import { IconDisc } from '../../shared/components/icon-disc';
import { Pill } from '../../shared/components/pill';
import { ErrorState, PageHeader, Skeleton } from '../../shared/components/states';
import { AppDatePipe } from '../../shared/pipes/app-date.pipe';

@Component({
  selector: 'app-admin-users',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, ButtonDirective, Card, Dialog, Icon, IconDisc, Pill, ErrorState, PageHeader, Skeleton, AppDatePipe],
  template: `
    <div class="page">
      <app-page-header label="Admin" title="GP accounts" subtitle="Create and manage accounts. Administrators can’t see patient data.">
        <app-icon-disc before name="lock" [size]="72" />
        <button appButton type="button" (click)="openCreate()"><app-icon name="plus" [size]="18" [stroke]="2.4" /> New GP account</button>
      </app-page-header>

      @if (error()) {
        <app-error title="We couldn’t load the accounts." [message]="error()!" (retry)="load()" />
      } @else if (users() === null) {
        <app-skeleton [rows]="3" [height]="60" />
      } @else {
        <app-card padding="sm">
          <div class="table-wrap">
            <table class="table">
              <caption class="sr-only">Accounts</caption>
              <thead><tr><th scope="col">Name</th><th scope="col">Role</th><th scope="col">Status</th><th scope="col">Last sign-in</th><th scope="col"><span class="sr-only">Actions</span></th></tr></thead>
              <tbody>
                @for (u of users(); track u.id) {
                  <tr>
                    <td>
                      <strong class="nm">{{ u.title ? u.title + ' ' : '' }}{{ u.firstName }} {{ u.lastName }}</strong><br />
                      <span class="small muted">{{ u.email }}{{ u.practiceName ? ' · ' + u.practiceName : '' }}</span>
                    </td>
                    <td>{{ u.role === 'admin' ? 'Admin' : 'GP' }}</td>
                    <td>
                      <div class="row-gap">
                        @if (u.active) { <app-pill tone="success">Active</app-pill> } @else { <app-pill tone="warm">Deactivated</app-pill> }
                        @if (u.mustChangePassword) { <app-pill tone="outline">Temporary password</app-pill> }
                      </div>
                    </td>
                    <td class="small">{{ u.lastSignInAt ? (u.lastSignInAt | appDate: 'datetime') : 'Never' }}</td>
                    <td class="acts">
                      @if (u.id !== me) {
                        <button appButton size="sm" variant="secondary" type="button" (click)="reset(u)">Reset password</button>
                        @if (u.active) { <button appButton size="sm" variant="danger" type="button" (click)="setActive(u, false)">Deactivate</button> }
                        @else { <button appButton size="sm" variant="secondary" type="button" (click)="setActive(u, true)">Reactivate</button> }
                      } @else { <span class="small muted">You</span> }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </app-card>
        <p class="small muted foot">{{ activeCount() }} active GP account{{ activeCount() === 1 ? '' : 's' }}.</p>
      }
    </div>

    <app-dialog [open]="creating()" labelId="nu-title" (dismiss)="creating.set(false)">
      <h2 id="nu-title">New GP account</h2>
      <p class="muted small sub">The GP signs in with a temporary password and must choose their own.</p>
      <form [formGroup]="form" (ngSubmit)="create()" novalidate class="stack">
        @if (formError()) { <div class="banner banner-warn" role="alert"><app-icon name="alert" [size]="18" /><strong>{{ formError() }}</strong></div> }
        <div class="grid-2">
          <div class="field"><label for="nf">First name</label><input id="nf" class="input" formControlName="firstName" [attr.aria-invalid]="bad('firstName')" /></div>
          <div class="field"><label for="nl">Last name</label><input id="nl" class="input" formControlName="lastName" [attr.aria-invalid]="bad('lastName')" /></div>
        </div>
        <div class="field">
          <label for="ne">Email</label><input id="ne" class="input" type="email" formControlName="email" [attr.aria-invalid]="bad('email')" />
          @if (bad('email')) { <p class="field-error"><app-icon name="alert" [size]="15" /> Enter a valid email address.</p> }
        </div>
        <div class="field"><label for="np">Practice (optional)</label><input id="np" class="input" formControlName="practiceName" /></div>
        <div class="dacts">
          <button appButton variant="ghost" type="button" (click)="creating.set(false)">Cancel</button>
          <button appButton type="submit" [disabled]="busy()">Create account</button>
        </div>
      </form>
    </app-dialog>

    <app-dialog [open]="!!temp()" labelId="tp-title" (dismiss)="temp.set(null)">
      @if (temp(); as t) {
        <h2 id="tp-title">{{ t.title }}</h2>
        <p class="muted small sub">Give this temporary password to {{ t.name }}. It is shown only once.</p>
        <div class="tp"><code>{{ t.password }}</code>
          <button appButton size="sm" variant="secondary" type="button" (click)="copy(t.password)">Copy</button></div>
        <div class="dacts"><button appButton type="button" (click)="temp.set(null)">Done</button></div>
      }
    </app-dialog>
  `,
  styles: `
    .nm { color: var(--primary); }
    .acts { display: flex; gap: 6px; justify-content: flex-end; flex-wrap: wrap; }
    .foot { margin-top: 10px; }
    .sub { margin: 6px 0 16px; }
    .dacts { display: flex; justify-content: flex-end; gap: 8px; margin-top: 8px; }
    .tp { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 14px 16px; border-radius: 16px; background: var(--surface); margin-bottom: 12px; }
    .tp code { font-family: inherit; font-weight: 800; font-size: 20px; color: var(--primary); letter-spacing: .02em; }
  `,
})
export class AdminUsers {
  private readonly api = inject(Api);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  protected readonly me = inject(AuthService).user()?.id;
  protected readonly users = signal<AdminUser[] | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly creating = signal(false);
  protected readonly busy = signal(false);
  protected readonly submitted = signal(false);
  protected readonly formError = signal<string | null>(null);
  protected readonly temp = signal<{ title: string; name: string; password: string } | null>(null);
  protected readonly activeCount = computed(() => this.users()?.filter((u) => u.role === 'gp' && u.active).length ?? 0);
  protected readonly form = inject(FormBuilder).nonNullable.group({
    firstName: ['', Validators.required],
    lastName: ['', Validators.required],
    email: ['', [Validators.required, Validators.email]],
    practiceName: [''],
  });

  constructor() {
    void this.load();
  }

  async load(): Promise<void> {
    this.error.set(null);
    try {
      this.users.set(await this.api.adminUsers());
    } catch (e) {
      this.error.set(toApiError(e).message);
    }
  }

  protected bad(k: 'firstName' | 'lastName' | 'email'): boolean {
    return this.form.controls[k].invalid && (this.form.controls[k].touched || this.submitted());
  }
  protected openCreate(): void {
    this.form.reset();
    this.submitted.set(false);
    this.formError.set(null);
    this.creating.set(true);
  }
  protected async create(): Promise<void> {
    this.submitted.set(true);
    if (this.form.invalid) return;
    this.busy.set(true);
    try {
      const r = await this.api.createUser(this.form.getRawValue());
      this.creating.set(false);
      this.temp.set({ title: 'Account created', name: `Dr. ${r.user.firstName} ${r.user.lastName}`, password: r.temporaryPassword });
      await this.load();
    } catch (e) {
      this.formError.set(toApiError(e).message);
    } finally {
      this.busy.set(false);
    }
  }
  protected async reset(u: AdminUser): Promise<void> {
    const ok = await this.confirm.ask({
      title: `Reset ${u.firstName} ${u.lastName}’s password?`,
      message: 'Their sessions are signed out and they must choose a new password at their next sign-in.',
      confirmLabel: 'Reset password',
      tone: 'danger',
      art: 'lock',
    });
    if (!ok) return;
    try {
      const r = await this.api.updateUser(u.id, { resetPassword: true });
      this.temp.set({ title: 'Password reset', name: `${u.firstName} ${u.lastName}`, password: r.temporaryPassword! });
      await this.load();
    } catch (e) {
      this.toast.show(toApiError(e).message, 'error');
    }
  }
  protected async setActive(u: AdminUser, active: boolean): Promise<void> {
    if (!active) {
      const ok = await this.confirm.ask({
        title: `Deactivate ${u.firstName} ${u.lastName}?`,
        message: 'They are signed out and can’t sign in until the account is reactivated. Their patients are kept.',
        confirmLabel: 'Deactivate',
        tone: 'danger',
        art: 'lock',
      });
      if (!ok) return;
    }
    try {
      await this.api.updateUser(u.id, { active });
      this.toast.show(active ? 'Account reactivated.' : 'Account deactivated.');
      await this.load();
    } catch (e) {
      this.toast.show(toApiError(e).message, 'error');
    }
  }
  protected async copy(t: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(t);
      this.toast.show('Copied.');
    } catch {
      this.toast.show('Copy failed. Select the text instead.', 'warn');
    }
  }
}
