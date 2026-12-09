import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, signal } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { APP_NAME } from '../../core/config';
import { ToastService } from '../../core/ui/toast.service';
import { Icon } from '../../shared/components/icon';
import { Logo } from '../../shared/components/logo';
import { ThemeToggle } from '../../shared/components/theme-toggle';

@Component({
  selector: 'app-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, Icon, ThemeToggle, Logo],
  host: { '(document:click)': 'onDocClick($event)', '(document:keydown.escape)': 'closeMenu(true)' },
  template: `
    <a class="skip" href="#main">Skip to content</a>
    <header class="top">
      <div class="top-inner">
        <a class="brand" [routerLink]="home()" aria-label="{{ appName }} home">
          <app-logo [size]="34" />
          <span class="brand-name">{{ appName }}</span>
        </a>

        <nav class="nav" aria-label="Main">
          @for (l of links(); track l.path) {
            <a class="nav-link" [routerLink]="l.path" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: l.exact }"
               ariaCurrentWhenActive="page">{{ l.label }}</a>
          }
        </nav>

        <div class="user">
          <button type="button" class="user-btn" (click)="toggleMenu()" [attr.aria-expanded]="menuOpen()"
                  aria-haspopup="true" aria-controls="user-menu">
            <span class="avatar" aria-hidden="true">{{ initials() }}</span>
            <span class="user-name">{{ auth.displayName() }}</span>
            <app-icon name="chevron-down" [size]="16" />
          </button>

          @if (menuOpen()) {
            <div class="menu" id="user-menu" role="menu" aria-label="Account">
              <div class="menu-head">
                <span class="avatar lg" aria-hidden="true">{{ initials() }}</span>
                <div>
                  <p class="m-name">{{ auth.displayName() }}</p>
                  <p class="m-mail">{{ auth.user()?.email }}</p>
                </div>
              </div>
              <div class="menu-section">
                <p class="menu-label" id="theme-label">Theme</p>
                <app-theme-toggle />
              </div>
              <div class="menu-sep"></div>
              <a role="menuitem" class="menu-item" routerLink="/settings" (click)="closeMenu()">
                <app-icon name="settings" /> Account settings
              </a>
              <a role="menuitem" class="menu-item" routerLink="/settings/security" (click)="closeMenu()">
                <app-icon name="shield" /> Security and login history
              </a>
              <button role="menuitem" type="button" class="menu-item" (click)="signOut()">
                <app-icon name="logout" /> Sign out
              </button>
            </div>
          }
        </div>
      </div>
    </header>

    <main id="main" tabindex="-1">
      <router-outlet />
    </main>
  `,
  styleUrl: './shell.scss',
})
export class Shell {
  protected readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly host = inject(ElementRef<HTMLElement>);
  protected readonly appName = APP_NAME;
  protected readonly menuOpen = signal(false);

  protected readonly home = computed(() => (this.auth.role() === 'admin' ? '/admin' : '/'));
  protected readonly links = computed(() =>
    this.auth.role() === 'admin'
      ? [{ path: '/admin', label: 'Accounts', exact: false }]
      : [
          { path: '/', label: 'Home', exact: true },
          { path: '/patients', label: 'Patients', exact: false },
          { path: '/referrals', label: 'Referrals', exact: false },
        ],
  );
  protected readonly initials = computed(() => {
    const u = this.auth.user();
    return u ? (u.firstName[0] + u.lastName[0]).toUpperCase() : '';
  });

  protected toggleMenu(): void {
    this.menuOpen.update((v) => !v);
  }
  protected closeMenu(restoreFocus = false): void {
    if (!this.menuOpen()) return;
    this.menuOpen.set(false);
    if (restoreFocus) (this.host.nativeElement.querySelector('.user-btn') as HTMLElement | null)?.focus();
  }
  protected onDocClick(e: MouseEvent): void {
    const user = this.host.nativeElement.querySelector('.user');
    if (this.menuOpen() && user && !user.contains(e.target as Node)) this.menuOpen.set(false);
  }
  protected async signOut(): Promise<void> {
    this.menuOpen.set(false);
    await this.auth.signOut('manual');
    this.toast.show('You are signed out.', 'info');
  }
}
