import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { formatDate } from '@angular/common';
import { RISK_LABELS, RISK_THRESHOLDS, RiskLevel } from '../../core/config';

export interface TrendPoint {
  date: string;
  probability: number;
  level: RiskLevel;
}

/**
 * Estimated risk of one patient for one disease across visits, with the level bands behind it.
 * Single series: no legend; the card title names it. Hover/focus a point for its value.
 */
@Component({
  selector: 'app-risk-trend',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="wrap">
      <svg [attr.viewBox]="'0 0 ' + W + ' ' + H" role="img" [attr.aria-label]="ariaLabel()" preserveAspectRatio="none">
        <rect class="band high" [attr.x]="L" [attr.y]="y(1)" [attr.width]="W - L - R" [attr.height]="y(hi) - y(1)" />
        <rect class="band moderate" [attr.x]="L" [attr.y]="y(hi)" [attr.width]="W - L - R" [attr.height]="y(lo) - y(hi)" />
        <rect class="band low" [attr.x]="L" [attr.y]="y(lo)" [attr.width]="W - L - R" [attr.height]="y(0) - y(lo)" />
        <text class="bl" [attr.x]="L - 6" [attr.y]="y(hi) + 4" text-anchor="end">{{ pct(hi) }}</text>
        <text class="bl" [attr.x]="L - 6" [attr.y]="y(lo) + 4" text-anchor="end">{{ pct(lo) }}</text>
        @if (pts().length > 1) { <polyline class="line" [attr.points]="poly()" /> }
        @for (p of pts(); track $index) {
          <circle class="dot" [attr.data-level]="p.level" [attr.cx]="p.x" [attr.cy]="p.y" r="5" />
          <circle class="hit" [attr.cx]="p.x" [attr.cy]="p.y" r="14" tabindex="0" role="button"
                  [attr.aria-label]="p.label" (mouseenter)="hover.set($index)" (mouseleave)="hover.set(null)"
                  (focus)="hover.set($index)" (blur)="hover.set(null)" />
        }
      </svg>
      @if (hover() !== null) {
        @let p = pts()[hover()!];
        <div class="tip" [style.left.%]="(p.x / W) * 100" [style.top.%]="(p.y / H) * 100" role="tooltip">
          <strong>{{ levelWord(p.level) }} · {{ pct(p.probability) }}</strong><span>{{ p.dateLabel }}</span>
        </div>
      }
      <div class="axis"><span>{{ first() }}</span><span>{{ last() }}</span></div>
    </div>
  `,
  styles: `
    .wrap { position: relative; }
    svg { width: 100%; height: 120px; display: block; overflow: visible; }
    .band.low { fill: var(--risk-low-bg); }
    .band.moderate { fill: var(--risk-moderate-bg); }
    .band.high { fill: var(--risk-high-bg); opacity: .45; }
    .bl { font-size: 10px; fill: var(--muted); font-family: inherit; }
    .line { fill: none; stroke: var(--primary); stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; vector-effect: non-scaling-stroke; }
    .dot { fill: var(--card); stroke: var(--primary); stroke-width: 2; vector-effect: non-scaling-stroke; }
    .dot[data-level='high'] { fill: var(--primary); }
    .dot[data-level='moderate'] { fill: var(--line); }
    .hit { fill: transparent; cursor: pointer; outline: none; }
    .hit:focus-visible { stroke: var(--focus); stroke-width: 3; }
    .axis { display: flex; justify-content: space-between; padding-left: 34px; font-size: 11.5px; color: var(--muted); margin-top: 4px; }
    .tip { position: absolute; transform: translate(-50%, calc(-100% - 12px)); background: var(--float-surface); color: var(--ink); box-shadow: var(--shadow-float);
           border-radius: 12px; padding: 6px 10px; font-size: 12.5px; white-space: nowrap; display: flex; flex-direction: column; pointer-events: none; z-index: 2; }
    .tip strong { color: var(--primary); }
  `,
})
export class RiskTrend {
  readonly points = input.required<TrendPoint[]>();
  readonly name = input('Estimated risk');
  protected readonly W = 300;
  protected readonly H = 120;
  protected readonly L = 34;
  protected readonly R = 12;
  private readonly T = 8;
  private readonly B = 8;
  protected readonly lo = RISK_THRESHOLDS.low;
  protected readonly hi = RISK_THRESHOLDS.high;
  protected readonly hover = signal<number | null>(null);

  protected y(p: number): number {
    return this.T + (1 - p) * (this.H - this.T - this.B);
  }
  protected pct(p: number): string {
    return Math.round(p * 100) + '%';
  }
  protected levelWord(l: RiskLevel): string {
    return RISK_LABELS[l];
  }

  protected readonly pts = computed(() => {
    const ps = [...this.points()].sort((a, b) => a.date.localeCompare(b.date));
    const n = ps.length;
    const inner = this.W - this.L - this.R - 16;
    return ps.map((p, i) => {
      const dateLabel = formatDate(p.date, 'dd MMM yyyy', 'en-GB');
      return {
        ...p,
        x: this.L + 8 + (n === 1 ? inner / 2 : (inner * i) / (n - 1)),
        y: this.y(p.probability),
        dateLabel,
        label: `${dateLabel}: ${RISK_LABELS[p.level]}, estimated ${Math.round(p.probability * 100)}%`,
      };
    });
  });
  protected readonly poly = computed(() => this.pts().map((p) => `${p.x},${p.y}`).join(' '));
  protected readonly first = computed(() => this.pts()[0]?.dateLabel ?? '');
  protected readonly last = computed(() => (this.pts().length > 1 ? this.pts().at(-1)!.dateLabel : ''));
  protected readonly ariaLabel = computed(() => `${this.name()} over visits: ` + this.pts().map((p) => p.label).join('; '));
}
