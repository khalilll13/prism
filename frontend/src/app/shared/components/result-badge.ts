import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { Screening } from '../../core/api/models';
import { Pill } from './pill';
import { RiskBadge } from './risk-badge';

/** A screening result in one badge: risk level (+ estimated risk), guideline check, or skin condition. */
@Component({
  selector: 'app-result-badge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Pill, RiskBadge],
  template: `
    @let r = s();
    @if (r.disease === 'skin') {
      <app-pill tone="line">{{ condition() }}</app-pill>
    } @else if (r.level) {
      <app-risk-badge [level]="r.level" [probability]="r.kind === 'guideline' || compact() ? null : r.probability" suffix="" />
      @if (r.kind === 'guideline' && !compact()) { <app-pill tone="outline">guideline</app-pill> }
    }
  `,
  styles: `:host { display: inline-flex; gap: 6px; align-items: center; flex-wrap: wrap; }`,
})
export class ResultBadge {
  readonly s = input.required<Screening>();
  readonly compact = input(false);
  protected readonly condition = computed(() => {
    const top = this.s().topConditions?.[0];
    if (!top) return this.s().detail ?? 'Skin';
    const name = top.label.charAt(0).toUpperCase() + top.label.slice(1);
    return this.compact() ? name : `${name} · ${Math.round(top.probability * 100)}%`;
  });
}
