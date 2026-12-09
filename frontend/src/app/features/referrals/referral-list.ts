import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { toApiError } from '../../core/api/api';
import { Api, ReferralRow } from '../../core/api/api.service';
import { Page } from '../../core/api/models';
import { SPECIALTY_LABEL } from '../../core/clinical/actions';
import { Icon } from '../../shared/components/icon';
import { IconDisc } from '../../shared/components/icon-disc';
import { Pagination } from '../../shared/components/pagination';
import { ReferralStatus } from '../../shared/components/referral-status';
import { EmptyState, ErrorState, PageHeader, Skeleton } from '../../shared/components/states';
import { Tabs } from '../../shared/components/tabs';
import { AppDatePipe } from '../../shared/pipes/app-date.pipe';

@Component({
  selector: 'app-referral-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Icon, IconDisc, Pagination, ReferralStatus, EmptyState, ErrorState, PageHeader, Skeleton, Tabs, AppDatePipe],
  template: `
    <div class="page">
      <app-page-header label="Referrals" title="Your referrals" subtitle="Letters written from screening results. Open one to edit a draft, print it or update its status.">
        <app-icon-disc before name="clipboard" [size]="72" />
      </app-page-header>

      <div class="bar">
        <app-tabs [tabs]="tabs" [(active)]="status" label="Filter by status" />
        <div class="input-wrap search">
          <label class="sr-only" for="rq">Search referrals</label>
          <input id="rq" class="input" type="search" placeholder="Patient, file number or specialty" (input)="onSearch($any($event.target).value)" />
          <span class="input-action" aria-hidden="true"><app-icon name="search" [size]="18" /></span>
        </div>
      </div>

      @if (error()) {
        <app-error title="We couldn’t load your referrals." [message]="error()!" (retry)="load()" />
      } @else if (!data()) {
        <app-skeleton [rows]="5" [height]="66" />
      } @else if (data()!.items.length === 0) {
        <app-empty art="clipboard" [title]="q() || status() !== 'all' ? 'No referral matches' : 'No referrals yet'"
                   message="Referrals are written from a high or moderate result during a visit." />
      } @else {
        <ul class="list">
          @for (r of data()!.items; track r.id) {
            <li>
              <a class="list-row" [routerLink]="['/referrals', r.id]">
                <span class="avatar-sm" aria-hidden="true">{{ initials(r.patientName) }}</span>
                <span class="grow">
                  <span class="name">{{ r.patientName }}</span><span class="meta"> · {{ r.patientFileNumber }}</span><br />
                  <span class="meta">{{ specialty[r.specialty] }} · written {{ r.createdAt | appDate }}{{ r.sentAt ? ' · sent ' + (r.sentAt | appDate) : '' }}</span>
                </span>
                <app-referral-status [status]="r.status" />
                <app-icon class="chev" name="arrow-right" [size]="18" />
              </a>
            </li>
          }
        </ul>
        <app-pagination [page]="data()!.page" [size]="data()!.size" [total]="data()!.total" (pageChange)="page.set($event)" />
      }
    </div>
  `,
  styles: `
    .bar { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; margin-bottom: 16px; }
    .search { width: min(360px, 100%); }
  `,
})
export class ReferralList {
  private readonly api = inject(Api);
  protected readonly specialty = SPECIALTY_LABEL;
  protected readonly tabs = [
    { id: 'all', label: 'All' }, { id: 'draft', label: 'Drafts' }, { id: 'sent', label: 'Sent' }, { id: 'answered', label: 'Answered' },
  ];
  protected readonly status = signal('all');
  protected readonly q = signal('');
  protected readonly page = signal(0);
  protected readonly data = signal<Page<ReferralRow> | null>(null);
  protected readonly error = signal<string | null>(null);
  private timer: ReturnType<typeof setTimeout> | null = null;
  private readonly query = computed(() => ({ status: this.status() === 'all' ? '' : this.status(), q: this.q(), page: this.page(), size: 10 }));

  constructor() {
    effect(() => {
      this.query();
      untracked(() => void this.load());
    });
    effect(() => {
      this.status();
      untracked(() => this.page.set(0));
    });
  }

  protected onSearch(v: string): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.q.set(v.trim());
      this.page.set(0);
    }, 250);
  }
  protected initials(name: string): string {
    return name.split(' ').map((x) => x[0]).slice(0, 2).join('');
  }

  async load(): Promise<void> {
    this.error.set(null);
    try {
      this.data.set(await this.api.referrals(this.query()));
    } catch (e) {
      this.error.set(toApiError(e).message);
    }
  }
}
