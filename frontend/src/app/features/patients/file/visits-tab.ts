import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Screening } from '../../../core/api/models';
import { DISEASE_LABEL } from '../../../core/ui/illustrations';
import { ButtonDirective } from '../../../shared/components/button';
import { Icon } from '../../../shared/components/icon';
import { Pill } from '../../../shared/components/pill';
import { ResultBadge } from '../../../shared/components/result-badge';
import { EmptyState } from '../../../shared/components/states';
import { AppDatePipe } from '../../../shared/pipes/app-date.pipe';
import type { PatientFileData } from '../patient-file';

@Component({
  selector: 'app-visits-tab',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, ButtonDirective, Icon, Pill, ResultBadge, EmptyState, AppDatePipe],
  template: `
    @if (rows().length === 0) {
      <app-empty art="clipboard" title="No visits yet" message="Start a visit to record values and run the five screenings.">
        <button appButton variant="coral" type="button" (click)="start.emit()">Start a visit</button>
      </app-empty>
    } @else {
      <ul class="list">
        @for (r of rows(); track r.v.id) {
          <li>
            <a class="list-row" [routerLink]="['/visits', r.v.id]">
              <span class="date">
                <span class="d1">{{ r.v.startedAt | appDate: 'day' }}</span>
                <span class="d2">{{ r.v.startedAt | appDate: 'time' }}</span>
              </span>
              <span class="grow">
                <span class="row-gap">
                  @if (r.v.status === 'open') { <app-pill tone="coral">Open</app-pill> } @else { <app-pill tone="line">Closed</app-pill> }
                  <span class="meta">{{ r.count }} values recorded · {{ r.v.startedAt | appDate }}</span>
                </span>
                <span class="res">
                  @for (s of r.screenings; track s.id) {
                    <span class="r"><span class="rn">{{ label[s.disease] }}</span> <app-result-badge [s]="s" [compact]="true" /></span>
                  } @empty {
                    <span class="meta">No screening run</span>
                  }
                </span>
              </span>
              <app-icon class="chev" name="arrow-right" [size]="18" />
            </a>
          </li>
        }
      </ul>
    }
  `,
  styles: `
    .date { display: flex; flex-direction: column; align-items: center; justify-content: center; min-width: 86px; padding: 8px; border-radius: 14px; background: var(--surface); }
    .d1 { font-weight: 800; color: var(--primary); font-size: 14px; }
    .d2 { font-size: 12px; color: var(--muted); }
    .res { display: flex; flex-wrap: wrap; gap: 8px 14px; margin-top: 8px; }
    .r { display: inline-flex; align-items: center; gap: 6px; }
    .rn { font-size: 13px; font-weight: 700; color: var(--muted); }
  `,
})
export class VisitsTab {
  readonly data = input.required<PatientFileData>();
  readonly start = output<void>();
  protected readonly label = DISEASE_LABEL;
  protected readonly rows = computed(() => {
    const byVisit = new Map<string, Screening[]>();
    for (const s of this.data().screenings) byVisit.set(s.visitId, [...(byVisit.get(s.visitId) ?? []), s]);
    return this.data().visits.map((v) => ({
      v,
      count: Object.values(v.values).filter((x) => x && x.measuredAt.slice(0, 10) === v.startedAt.slice(0, 10)).length,
      screenings: (byVisit.get(v.id) ?? []).sort((a, b) => a.disease.localeCompare(b.disease)),
    }));
  });
}
