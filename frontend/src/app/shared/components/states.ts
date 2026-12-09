import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { IllustrationName } from '../../core/ui/illustrations';
import { ButtonDirective } from './button';
import { Icon } from './icon';
import { IconDisc } from './icon-disc';

/** Empty state: large illustration, short text, optional actions (projected). */
@Component({
  selector: 'app-empty',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconDisc],
  template: `
    <app-icon-disc [name]="art()" [size]="compact() ? 84 : 132" tone="card" />
    <p class="t">{{ title() }}</p>
    @if (message()) { <p class="m">{{ message() }}</p> }
    <div class="a"><ng-content /></div>
  `,
  styles: `
    :host { display: flex; flex-direction: column; align-items: center; text-align: center; gap: 8px; padding: 36px 20px; border-radius: var(--r-card); background: var(--surface); }
    :host(.compact) { padding: 22px 16px; }
    .t { font-weight: 800; color: var(--primary); font-size: 17px; margin-top: 6px; }
    .m { color: var(--muted); max-width: 420px; font-size: 14.5px; }
    .a:not(:empty) { margin-top: 10px; display: flex; gap: 8px; flex-wrap: wrap; justify-content: center; }
  `,
  host: { '[class.compact]': 'compact()' },
})
export class EmptyState {
  readonly art = input<IllustrationName>('clipboard');
  readonly title = input.required<string>();
  readonly message = input<string | null>(null);
  readonly compact = input(false);
}

/** Error state with retry. */
@Component({
  selector: 'app-error',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, ButtonDirective],
  template: `
    <div class="banner banner-warn" role="alert">
      <app-icon name="alert" [size]="18" />
      <div class="b">
        <strong>{{ title() }}</strong>
        <span>{{ message() }}</span>
      </div>
      <button appButton size="sm" variant="secondary" type="button" (click)="retry.emit()">Try again</button>
    </div>
  `,
  styles: `.b { flex: 1; display: flex; flex-direction: column; } .banner { align-items: center; }`,
})
export class ErrorState {
  readonly title = input('Something went wrong.');
  readonly message = input('');
  readonly retry = output<void>();
}

/** Skeleton rows while a list loads. */
@Component({
  selector: 'app-skeleton',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-busy': 'true', role: 'status', 'aria-label': 'Loading' },
  template: `@for (r of rowsArr(); track $index) { <div class="row" [style.height.px]="height()"></div> }`,
  styles: `
    :host { display: flex; flex-direction: column; gap: 10px; }
    .row { border-radius: 16px; background: linear-gradient(90deg, var(--surface) 0%, var(--card-tint) 50%, var(--surface) 100%); background-size: 200% 100%; animation: sh 1.3s ease-in-out infinite; }
    @keyframes sh { from { background-position: 100% 0; } to { background-position: -100% 0; } }
  `,
})
export class Skeleton {
  readonly rows = input(4);
  readonly height = input(56);
  protected rowsArr() {
    return Array.from({ length: this.rows() });
  }
}

/** Page header: pill label + title + optional actions. */
@Component({
  selector: 'app-page-header',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="l">
      <ng-content select="[before]" />
      <div>
        @if (label()) { <p class="lbl">{{ label() }}</p> }
        <h1>{{ title() }}</h1>
        @if (subtitle()) { <p class="sub">{{ subtitle() }}</p> }
      </div>
    </div>
    <div class="r"><ng-content /></div>
  `,
  styles: `
    :host { display: flex; align-items: flex-end; justify-content: space-between; gap: 20px; flex-wrap: wrap; margin-bottom: 24px; }
    .l { display: flex; align-items: center; gap: 18px; }
    .lbl { display: inline-block; text-transform: uppercase; letter-spacing: .09em; font-size: 11.5px; font-weight: 800; color: var(--accent); background: var(--card-tint); padding: 5px 13px; border-radius: 999px; margin-bottom: 8px; }
    .sub { color: var(--muted); margin-top: 4px; }
    .r { display: flex; gap: 10px; flex-wrap: wrap; }
  `,
})
export class PageHeader {
  readonly label = input<string | null>(null);
  readonly title = input.required<string>();
  readonly subtitle = input<string | null>(null);
}
