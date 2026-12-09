import { ChangeDetectionStrategy, Component, computed, effect, inject, input, linkedSignal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { IconDisc } from '../../shared/components/icon-disc';
import { PageHeader } from '../../shared/components/states';
import { Tabs } from '../../shared/components/tabs';
import { PreferencesPanel } from './preferences-panel';
import { ProfilePanel } from './profile-panel';
import { SecurityPanel } from './security-panel';

@Component({
  selector: 'app-settings-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconDisc, PageHeader, Tabs, ProfilePanel, SecurityPanel, PreferencesPanel],
  template: `
    <div class="page">
      <app-page-header label="Settings" title="Account settings" [subtitle]="auth.user()?.email ?? null">
        <app-icon-disc before [name]="active() === 'security' ? 'lock' : 'filter'" [size]="72" />
      </app-page-header>
      <app-tabs [tabs]="tabs()" [(active)]="active" label="Settings sections" />
      <section class="panel" role="tabpanel" [id]="'panel-' + active()" [attr.aria-labelledby]="'tab-' + active()">
        @switch (active()) {
          @case ('profile') { <app-profile-panel /> }
          @case ('security') { <app-security-panel /> }
          @case ('preferences') { <app-preferences-panel /> }
        }
      </section>
    </div>
  `,
  styles: `.panel { margin-top: 20px; }`,
})
export class SettingsPage {
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  readonly tab = input<string | undefined>(undefined);
  protected readonly active = linkedSignal(() => (['profile', 'security', 'preferences'].includes(this.tab() ?? '') ? this.tab()! : 'profile'));
  protected readonly tabs = computed(() => [
    { id: 'profile', label: 'Profile' },
    { id: 'security', label: 'Security' },
    { id: 'preferences', label: 'Preferences' },
  ]);

  constructor() {
    effect(() => {
      const a = this.active();
      untracked(() => {
        if (a !== this.tab()) void this.router.navigate(['/settings', a], { replaceUrl: true });
      });
    });
  }
}
