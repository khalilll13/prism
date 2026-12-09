import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { formatDate } from '@angular/common';
import { toApiError } from '../../core/api/api';
import { UserPreferences } from '../../core/api/models';
import { AuthService } from '../../core/auth/auth.service';
import { ThemePreference, ThemeService } from '../../core/theme/theme.service';
import { ToastService } from '../../core/ui/toast.service';
import { Card } from '../../shared/components/card';
import { Icon } from '../../shared/components/icon';

@Component({
  selector: 'app-preferences-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Card, Icon],
  template: `
    <div class="grid">
      <app-card>
        <h2 class="h">Theme</h2>
        <p class="small muted hint">Light is the default and the theme used on the projector. Printing always uses light.</p>
        <div class="themes" role="radiogroup" aria-label="Theme">
          @for (t of themes; track t.value) {
            <button type="button" role="radio" class="th" [attr.aria-checked]="theme.preference() === t.value" (click)="theme.use(t.value)">
              <span class="prev" [attr.data-prev]="t.value"><span></span><span></span><span></span></span>
              <span class="tl"><app-icon [name]="t.icon" [size]="16" /> {{ t.label }}</span>
            </button>
          }
        </div>
      </app-card>

      <app-card>
        <h2 class="h">Units and dates</h2>
        <div class="stack">
          <div class="field">
            <label for="gu">Blood glucose</label>
            <select id="gu" class="input" [value]="prefs().glucoseUnit" (change)="set({ glucoseUnit: $any($event.target).value })">
              <option value="mg/dL">mg/dL</option><option value="mmol/L">mmol/L</option>
            </select>
          </div>
          <div class="field">
            <label for="cu">Serum creatinine</label>
            <select id="cu" class="input" [value]="prefs().creatinineUnit" (change)="set({ creatinineUnit: $any($event.target).value })">
              <option value="mg/dL">mg/dL</option><option value="µmol/L">µmol/L</option>
            </select>
          </div>
          <div class="field">
            <label for="df">Date format</label>
            <select id="df" class="input" [value]="prefs().dateFormat" (change)="set({ dateFormat: $any($event.target).value })">
              @for (f of formats; track f) { <option [value]="f">{{ sample(f) }}</option> }
            </select>
          </div>
          <p class="small muted">Values are stored in one unit; the visit form converts them for display. You can still switch units for one visit.</p>
        </div>
      </app-card>
    </div>
  `,
  styles: `
    .grid { display: grid; grid-template-columns: 1.3fr 1fr; gap: 20px; align-items: start; }
    .h { font-size: 17px; margin-bottom: 6px; }
    .hint { margin-bottom: 16px; }
    .themes { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
    .th { display: flex; flex-direction: column; gap: 10px; padding: 10px; border: 0; border-radius: 18px; background: var(--surface); cursor: pointer; font: inherit; color: var(--ink); box-shadow: inset 0 0 0 2px transparent; }
    .th[aria-checked='true'] { box-shadow: inset 0 0 0 2.5px var(--primary); }
    .tl { display: flex; align-items: center; gap: 6px; font-weight: 700; font-size: 14px; justify-content: center; }
    .prev { display: flex; flex-direction: column; gap: 6px; padding: 12px; border-radius: 12px; height: 88px; }
    .prev span { display: block; height: 12px; border-radius: 99px; }
    .prev span:nth-child(1) { width: 60%; } .prev span:nth-child(2) { width: 90%; } .prev span:nth-child(3) { width: 40%; height: 18px; }
    /* fixed preview swatches showing each theme (illustrative, not tokens) */
    .prev[data-prev='light'] { background: #fcfaf5; } .prev[data-prev='light'] span { background: #e7dcf3; } .prev[data-prev='light'] span:nth-child(3) { background: #4c3370; }
    .prev[data-prev='dark'] { background: #1c1524; } .prev[data-prev='dark'] span { background: #3a2d48; } .prev[data-prev='dark'] span:nth-child(3) { background: #e3d2f5; }
    .prev[data-prev='system'] { background: linear-gradient(135deg, #fcfaf5 50%, #1c1524 50%); } .prev[data-prev='system'] span { background: #a99bb5; }
    @media (max-width: 900px) { .grid { grid-template-columns: 1fr; } }
  `,
})
export class PreferencesPanel {
  protected readonly theme = inject(ThemeService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  protected readonly prefs = computed(() => this.auth.user()!.preferences);
  protected readonly themes: { value: ThemePreference; label: string; icon: string }[] = [
    { value: 'light', label: 'Light', icon: 'sun' },
    { value: 'dark', label: 'Dark', icon: 'moon' },
    { value: 'system', label: 'Same as system', icon: 'monitor' },
  ];
  protected readonly formats: UserPreferences['dateFormat'][] = ['dd MMM yyyy', 'dd/MM/yyyy', 'yyyy-MM-dd'];

  protected sample(f: string): string {
    return formatDate(new Date(), f, 'en-GB');
  }
  protected async set(p: Partial<UserPreferences>): Promise<void> {
    try {
      await this.auth.updatePreferences(p);
      this.toast.show('Preferences saved.');
    } catch (e) {
      this.toast.show(toApiError(e).message, 'error');
    }
  }
}
