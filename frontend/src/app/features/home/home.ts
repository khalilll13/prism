import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { toApiError } from '../../core/api/api';
import { Api, FollowUpRow, PatientRow, TodayVisit, UnactionedScreening } from '../../core/api/api.service';
import { AuthService } from '../../core/auth/auth.service';
import { DISEASE_ILLUSTRATION, DISEASE_LABEL } from '../../core/ui/illustrations';
import { ToastService } from '../../core/ui/toast.service';
import { ButtonDirective } from '../../shared/components/button';
import { Card } from '../../shared/components/card';
import { Icon } from '../../shared/components/icon';
import { IconDisc } from '../../shared/components/icon-disc';
import { Pill } from '../../shared/components/pill';
import { RiskBadge } from '../../shared/components/risk-badge';
import { EmptyState, ErrorState, Skeleton } from '../../shared/components/states';
import { AppDatePipe, relativeDays } from '../../shared/pipes/app-date.pipe';

@Component({
  selector: 'app-home',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, ButtonDirective, Card, Icon, IconDisc, Pill, RiskBadge, EmptyState, ErrorState, Skeleton, AppDatePipe],
  templateUrl: './home.html',
  styleUrl: './home.scss',
})
export class Home {
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  protected readonly auth = inject(AuthService);
  protected readonly today = new Date();
  protected readonly todayIso = new Date().toISOString().slice(0, 10);
  protected readonly diseaseLabel = DISEASE_LABEL;
  protected readonly diseaseArt = DISEASE_ILLUSTRATION;

  protected readonly visits = signal<TodayVisit[] | null>(null);
  protected readonly recent = signal<PatientRow[] | null>(null);
  protected readonly unactioned = signal<UnactionedScreening[] | null>(null);
  protected readonly tests = signal<FollowUpRow[] | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly search = signal('');

  protected readonly greeting = computed(() => {
    const h = new Date().getHours();
    return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  });
  protected readonly taskCount = computed(() => (this.unactioned()?.length ?? 0) + (this.tests()?.length ?? 0));

  constructor() {
    void this.load();
  }

  async load(): Promise<void> {
    this.error.set(null);
    try {
      const [visits, recent, unactioned, follow] = await Promise.all([
        this.api.todayVisits(), this.api.patients({ sort: 'recent', size: 5 }), this.api.unactionedHighRisk(), this.api.followUps(false),
      ]);
      this.visits.set(visits);
      this.recent.set(recent.items.filter((p) => p.lastOpenedAt));
      this.unactioned.set(unactioned);
      this.tests.set(follow.filter((f) => f.type === 'test'));
    } catch (e) {
      this.error.set(toApiError(e).message);
    }
  }

  protected find(): void {
    void this.router.navigate(['/patients'], { queryParams: { q: this.search().trim() || null } });
  }
  protected rel(iso: string): string {
    return relativeDays(iso);
  }
  protected async markDone(f: FollowUpRow): Promise<void> {
    try {
      await this.api.updateFollowUp(f.id, { done: true });
      this.tests.update((xs) => xs?.filter((x) => x.id !== f.id) ?? null);
      this.toast.show(`Marked done: ${f.label}.`);
    } catch {
      this.toast.show('Could not update the follow-up.', 'error');
    }
  }
}
