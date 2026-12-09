import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export type CardTone = 'card' | 'tint' | 'surface' | 'warm';

/** Rounded surface with no visible border — a tone step separates it from the page. */
@Component({
  selector: 'app-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'app-card',
    '[class.tone-tint]': "tone() === 'tint'",
    '[class.tone-surface]': "tone() === 'surface'",
    '[class.tone-warm]': "tone() === 'warm'",
    '[class.pad-sm]': "padding() === 'sm'",
    '[class.pad-lg]': "padding() === 'lg'",
    '[class.pad-none]': "padding() === 'none'",
  },
  template: `<ng-content />`,
  styles: `
    :host {
      display: block;
      background: var(--card);
      color: var(--ink);
      border-radius: var(--r-card);
      padding: var(--space-5);
    }
    :host(.tone-tint) { background: var(--card-tint); }
    :host(.tone-surface) { background: var(--surface); }
    :host(.tone-warm) { background: var(--warm); }
    :host(.pad-sm) { padding: var(--space-4); border-radius: var(--r-card-sm); }
    :host(.pad-lg) { padding: var(--space-6); }
    :host(.pad-none) { padding: 0; overflow: hidden; }
  `,
})
export class Card {
  readonly tone = input<CardTone>('card');
  readonly padding = input<'none' | 'sm' | 'md' | 'lg'>('md');
}
