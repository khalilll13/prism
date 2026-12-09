import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';

export interface TabDef {
  id: string;
  label: string;
  count?: number | null;
}

/** Pill tabs with arrow-key navigation. Panels use id `panel-{id}` and aria-labelledby `tab-{id}`. */
@Component({
  selector: 'app-tabs',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="tl" role="tablist" [attr.aria-label]="label()" (keydown)="key($event)">
      @for (t of tabs(); track t.id) {
        <button type="button" role="tab" class="tab" [id]="'tab-' + t.id" [attr.aria-controls]="'panel-' + t.id"
                [attr.aria-selected]="active() === t.id" [attr.tabindex]="active() === t.id ? 0 : -1" (click)="active.set(t.id)">
          {{ t.label }}
          @if (t.count) { <span class="c">{{ t.count }}</span> }
        </button>
      }
    </div>
  `,
  styles: `
    .tl { display: inline-flex; gap: 4px; padding: 4px; border-radius: 999px; background: var(--surface); flex-wrap: wrap; }
    .tab { display: inline-flex; align-items: center; gap: 8px; border: 0; background: transparent; color: var(--muted); font: inherit; font-weight: 700; font-size: 14.5px; padding: 9px 18px; border-radius: 999px; cursor: pointer; }
    .tab:hover { color: var(--primary); }
    .tab[aria-selected='true'] { background: var(--card); color: var(--primary); box-shadow: 0 1px 2px rgb(43 29 51 / .07); }
    .c { min-width: 22px; padding: 0 7px; border-radius: 999px; background: var(--card-tint); color: var(--accent); font-size: 12px; line-height: 20px; text-align: center; }
  `,
})
export class Tabs {
  readonly tabs = input.required<TabDef[]>();
  readonly label = input('Sections');
  readonly active = model.required<string>();

  protected key(e: KeyboardEvent): void {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const ts = this.tabs();
    const i = ts.findIndex((t) => t.id === this.active());
    const n = ts[(i + (e.key === 'ArrowRight' ? 1 : -1) + ts.length) % ts.length];
    this.active.set(n.id);
    (e.currentTarget as HTMLElement).querySelector<HTMLElement>(`#tab-${n.id}`)?.focus();
  }
}
