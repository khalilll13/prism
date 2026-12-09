import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export type PillTone = 'chip' | 'label' | 'line' | 'coral' | 'warm' | 'success' | 'outline';

/** Fully round pill for section labels, tags and chips. */
@Component({
  selector: 'app-pill',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'app-pill', '[attr.data-tone]': 'tone()' },
  template: `<ng-content />`,
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      width: fit-content;
      padding: 4px 12px;
      border-radius: var(--r-pill);
      font-size: var(--fs-tiny);
      font-weight: 800;
      line-height: 1.5;
      background: var(--card-tint);
      color: var(--accent);
      white-space: nowrap;
    }
    /* Section label above a page title (deck cue) */
    :host([data-tone='label']) {
      text-transform: uppercase;
      letter-spacing: 0.09em;
      font-size: 11.5px;
      padding: 5px 13px;
    }
    :host([data-tone='line']) { background: var(--line); color: var(--primary); }
    :host([data-tone='coral']) { background: var(--coral); color: var(--on-coral); }
    :host([data-tone='warm']) { background: var(--warm); color: var(--coral-text); }
    :host([data-tone='success']) { background: var(--success-bg); color: var(--success-fg); }
    :host([data-tone='outline']) { background: transparent; color: var(--accent); box-shadow: inset 0 0 0 1.5px var(--line); }
  `,
})
export class Pill {
  readonly tone = input<PillTone>('chip');
}
