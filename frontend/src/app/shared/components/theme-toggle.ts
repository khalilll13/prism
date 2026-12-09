import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { ThemePreference, ThemeService } from '../../core/theme/theme.service';
import { Icon } from './icon';

/** Segmented Light / Dark / Same as system switch. Keyboard: arrow keys move between options. */
@Component({
  selector: 'app-theme-toggle',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  host: { class: 'app-theme-toggle', '[class.compact]': 'compact()' },
  template: `
    <div class="seg" role="radiogroup" aria-label="Theme" (keydown)="onKey($event)">
      @for (o of options; track o.value) {
        <button type="button" role="radio" class="seg-btn"
                [attr.aria-checked]="theme.preference() === o.value"
                [attr.tabindex]="theme.preference() === o.value ? 0 : -1"
                [attr.aria-label]="compact() ? o.label : null"
                [attr.title]="o.label"
                (click)="theme.use(o.value)">
          <app-icon [name]="o.icon" [size]="16" />
          @if (!compact()) { <span>{{ o.short }}</span> }
        </button>
      }
    </div>
  `,
  styles: `
    .seg {
      display: inline-flex;
      gap: 2px;
      padding: 3px;
      border-radius: var(--r-pill);
      background: var(--card-tint);
    }
    .seg-btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-height: 34px;
      padding: 0 13px;
      border: 0;
      border-radius: var(--r-pill);
      background: transparent;
      color: var(--muted);
      font: inherit;
      font-size: 13.5px;
      font-weight: 700;
      cursor: pointer;
      transition: background-color 0.15s ease, color 0.15s ease;
    }
    .seg-btn:hover { color: var(--primary); }
    .seg-btn[aria-checked='true'] {
      background: var(--card);
      color: var(--primary);
      box-shadow: 0 1px 2px rgb(43 29 51 / 0.08);
    }
    :host(.compact) .seg-btn { padding: 0; width: 34px; justify-content: center; }
  `,
})
export class ThemeToggle {
  protected readonly theme = inject(ThemeService);
  readonly compact = input(false);

  protected readonly options: { value: ThemePreference; label: string; short: string; icon: string }[] = [
    { value: 'light', label: 'Light theme', short: 'Light', icon: 'sun' },
    { value: 'dark', label: 'Dark theme', short: 'Dark', icon: 'moon' },
    { value: 'system', label: 'Same as system', short: 'System', icon: 'monitor' },
  ];

  protected onKey(e: KeyboardEvent): void {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    const i = this.options.findIndex((o) => o.value === this.theme.preference());
    const step = e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1;
    const next = this.options[(i + step + this.options.length) % this.options.length];
    this.theme.use(next.value);
    const host = (e.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>('button');
    host[this.options.indexOf(next)]?.focus();
  }
}
