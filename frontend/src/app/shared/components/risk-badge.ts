import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RISK_LABELS, RiskLevel } from '../../core/config';
import { Icon } from './icon';

/**
 * Risk level as a word AND a colour (never colour alone), plus an icon for High.
 * The optional percentage is the patient's own estimated risk (a prediction),
 * shown smaller than the level. Never use this for model metrics.
 */
@Component({
  selector: 'app-risk-badge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  host: {
    class: 'app-risk-badge',
    '[attr.data-level]': 'level()',
    '[attr.data-size]': 'size()',
    role: 'status',
    '[attr.aria-label]': 'ariaLabel()',
  },
  template: `
    @if (level() === 'high') {
      <app-icon name="alert" [size]="size() === 'lg' ? 18 : 15" [stroke]="2.4" />
    } @else if (level() === 'moderate') {
      <span class="dot dot-half" aria-hidden="true"></span>
    } @else {
      <span class="dot" aria-hidden="true"></span>
    }
    <span class="word">{{ word() }}</span>
    @if (percent() !== null) {
      <span class="pct">{{ percent() }}%</span>
    }
  `,
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      width: fit-content;
      padding: 5px 13px 5px 11px;
      border-radius: var(--r-pill);
      font-weight: 800;
      font-size: 13px;
      line-height: 1.4;
      white-space: nowrap;
    }
    :host([data-level='low']) { background: var(--risk-low-bg); color: var(--risk-low-fg); }
    :host([data-level='moderate']) { background: var(--risk-moderate-bg); color: var(--risk-moderate-fg); }
    :host([data-level='high']) { background: var(--risk-high-bg); color: var(--risk-high-fg); }
    :host([data-size='lg']) { font-size: 16px; padding: 8px 18px 8px 14px; gap: 9px; }
    .dot { width: 9px; height: 9px; border-radius: 50%; border: 2px solid currentColor; }
    .dot-half { background: linear-gradient(90deg, currentColor 50%, transparent 50%); }
    .pct { font-weight: 700; font-size: 0.85em; opacity: 0.9; padding-left: 7px; border-left: 1.5px solid currentColor; }
  `,
})
export class RiskBadge {
  readonly level = input.required<RiskLevel>();
  /** 0–1. Optional. */
  readonly probability = input<number | null>(null);
  readonly size = input<'md' | 'lg'>('md');
  readonly suffix = input(' risk');

  protected readonly word = computed(() => RISK_LABELS[this.level()] + this.suffix());
  protected readonly percent = computed(() => {
    const p = this.probability();
    return p === null ? null : Math.round(p * 100);
  });
  protected readonly ariaLabel = computed(() => {
    const pct = this.percent();
    return `${RISK_LABELS[this.level()]} risk` + (pct !== null ? `, estimated ${pct}%` : '');
  });
}
