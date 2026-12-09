import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { toApiError } from '../../core/api/api';
import { Api } from '../../core/api/api.service';
import { LoginEvent, Page, Session } from '../../core/api/models';
import { ConfirmService } from '../../core/ui/confirm.service';
import { ToastService } from '../../core/ui/toast.service';
import { ButtonDirective } from '../../shared/components/button';
import { Card } from '../../shared/components/card';
import { Icon } from '../../shared/components/icon';
import { IconDisc } from '../../shared/components/icon-disc';
import { Pagination } from '../../shared/components/pagination';
import { Pill } from '../../shared/components/pill';
import { EmptyState, ErrorState, Skeleton } from '../../shared/components/states';
import { AppDatePipe } from '../../shared/pipes/app-date.pipe';

@Component({
  selector: 'app-security-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, ButtonDirective, Card, Icon, IconDisc, Pagination, Pill, EmptyState, ErrorState, Skeleton, AppDatePipe],
  template: `
    @if (failedNotice(); as f) {
      <div class="banner banner-warn notice" role="alert">
        <app-icon name="shield" [size]="20" />
        <span><strong>Someone tried to sign in to your account on {{ f.timestamp | appDate: 'datetime' }}</strong>
          from {{ f.browser }} on {{ f.device }}{{ f.location ? ' near ' + f.location : '' }} ({{ f.ip }}). If this wasn’t you, change your password and sign out of your other sessions.</span>
      </div>
    }

    <div class="top">
      <app-card class="pw">
        <div class="card-title"><h2>Password</h2><app-icon-disc name="lock" [size]="48" /></div>
        <p class="muted small">Use at least 10 characters with letters and numbers. Changing it signs you out everywhere else.</p>
        <a appButton variant="secondary" routerLink="/change-password" class="mt">Change password</a>
      </app-card>

      <app-card class="ses">
        <div class="card-title">
          <h2>Signed-in sessions</h2>
          <button appButton size="sm" variant="secondary" type="button" (click)="signOutOthers()" [disabled]="(sessions()?.length ?? 0) < 2">Sign out of all other sessions</button>
        </div>
        @if (sessions() === null) {
          <app-skeleton [rows]="2" [height]="50" />
        } @else {
          <ul class="sl">
            @for (s of sessions(); track s.id) {
              <li [class.cur]="s.current">
                <span class="grow"><strong>{{ s.browser }} on {{ s.device }}</strong><br />
                  <span class="small muted">{{ s.location ?? 'Unknown location' }} · {{ s.ip }} · active {{ s.lastSeenAt | appDate: 'datetime' }}</span></span>
                @if (s.current) { <app-pill tone="success">This session</app-pill> }
              </li>
            }
          </ul>
        }
      </app-card>
    </div>

    <app-card>
      <div class="card-title"><h2>Login history</h2></div>
      <div class="toolbar">
        <div class="field">
          <label for="lr">Result</label>
          <select id="lr" class="input" [value]="result()" (change)="result.set($any($event.target).value); page.set(0)">
            <option value="">All</option><option value="success">Successful</option><option value="failure">Failed</option>
          </select>
        </div>
        <div class="field"><label for="lf">From</label><input id="lf" class="input" type="date" [value]="from()" (change)="from.set($any($event.target).value); page.set(0)" /></div>
        <div class="field"><label for="lt">To</label><input id="lt" class="input" type="date" [value]="to()" (change)="to.set($any($event.target).value); page.set(0)" /></div>
        @if (result() || from() || to()) { <button appButton variant="ghost" type="button" (click)="clear()">Clear filters</button> }
      </div>
      @if (error()) {
        <app-error title="We couldn’t load the login history." [message]="error()!" (retry)="load()" />
      } @else if (history() === null) {
        <app-skeleton [rows]="5" [height]="44" />
      } @else if (history()!.items.length === 0) {
        <app-empty [compact]="true" art="lock" title="No sign-in matches these filters" />
      } @else {
        <div class="table-wrap">
          <table class="table">
            <caption class="sr-only">Sign-in events, newest first</caption>
            <thead><tr><th scope="col">Date and time</th><th scope="col">Result</th><th scope="col">Browser and device</th><th scope="col">IP address</th><th scope="col">Location</th></tr></thead>
            <tbody>
              @for (e of history()!.items; track e.id) {
                <tr [class.is-current]="e.current">
                  <td class="nowrap">{{ e.timestamp | appDate: 'datetime' }} @if (e.current) { <app-pill tone="success">This session</app-pill> }</td>
                  <td>
                    @if (e.success) { <span class="res ok"><app-icon name="check" [size]="15" [stroke]="2.6" /> Success</span> }
                    @else { <span class="res bad"><app-icon name="alert" [size]="15" /> Failed{{ e.failureReason === 'locked' ? ' (locked)' : e.failureReason === 'deactivated' ? ' (deactivated)' : '' }}</span> }
                  </td>
                  <td>{{ e.browser }} · {{ e.device }}</td>
                  <td class="mono">{{ e.ip }}</td>
                  <td>{{ e.location ?? '—' }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
        <app-pagination [page]="history()!.page" [size]="history()!.size" [total]="history()!.total" (pageChange)="page.set($event)" />
      }
    </app-card>
  `,
  styles: `
    .notice { margin-bottom: 20px; align-items: flex-start; font-size: 14.5px; }
    .top { display: grid; grid-template-columns: 1fr 1.6fr; gap: 20px; margin-bottom: 20px; align-items: start; }
    .mt { margin-top: 14px; }
    .sl { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
    .sl li { display: flex; align-items: center; gap: 10px; padding: 10px 14px; border-radius: 14px; background: var(--surface); }
    .sl li.cur { background: var(--card-tint); }
    .grow { flex: 1; }
    .nowrap { white-space: nowrap; }
    .mono { font-variant-numeric: tabular-nums; }
    .res { display: inline-flex; align-items: center; gap: 5px; font-weight: 700; }
    .res.ok { color: var(--success-fg); }
    .res.bad { color: var(--coral-text); }
    @media (max-width: 900px) { .top { grid-template-columns: 1fr; } }
  `,
})
export class SecurityPanel {
  private readonly api = inject(Api);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  protected readonly result = signal('');
  protected readonly from = signal('');
  protected readonly to = signal('');
  protected readonly page = signal(0);
  protected readonly history = signal<Page<LoginEvent> | null>(null);
  protected readonly recent = signal<LoginEvent[]>([]);
  protected readonly sessions = signal<Session[] | null>(null);
  protected readonly error = signal<string | null>(null);
  private readonly q = computed(() => ({ result: this.result(), from: this.from(), to: this.to(), page: this.page(), size: 10 }));

  /** The latest failed attempt that happened around (or after) this sign-in. */
  protected readonly failedNotice = computed(() => {
    const ev = this.recent();
    const i = ev.findIndex((e) => e.current);
    if (i < 0) return null;
    return ev.slice(0, i).find((e) => !e.success) ?? (ev[i + 1] && !ev[i + 1].success ? ev[i + 1] : null);
  });

  constructor() {
    effect(() => {
      this.q();
      untracked(() => void this.load());
    });
    void this.loadSessions();
    void this.api.loginHistory({ page: 0, size: 30 }).then((p) => this.recent.set(p.items)).catch(() => {});
  }

  protected clear(): void {
    this.result.set('');
    this.from.set('');
    this.to.set('');
    this.page.set(0);
  }

  async load(): Promise<void> {
    this.error.set(null);
    try {
      this.history.set(await this.api.loginHistory(this.q()));
    } catch (e) {
      this.error.set(toApiError(e).message);
    }
  }
  private async loadSessions(): Promise<void> {
    try {
      this.sessions.set(await this.api.sessions());
    } catch {
      this.sessions.set([]);
    }
  }

  protected async signOutOthers(): Promise<void> {
    const n = (this.sessions()?.length ?? 1) - 1;
    const ok = await this.confirm.ask({
      title: 'Sign out of all other sessions?',
      message: `${n} other session${n > 1 ? 's' : ''} will be signed out. This one stays signed in.`,
      confirmLabel: 'Sign out others',
      tone: 'danger',
      art: 'lock',
    });
    if (!ok) return;
    try {
      const r = await this.api.signOutOthers();
      this.toast.show(`${r.signedOut} other session${r.signedOut === 1 ? '' : 's'} signed out.`);
      await this.loadSessions();
    } catch (e) {
      this.toast.show(toApiError(e).message, 'error');
    }
  }
}
