import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { AuthService } from './core/auth/auth.service';
import { SessionTimerService } from './core/session/session-timer.service';
import { ThemeService } from './core/theme/theme.service';
import { SessionWarning } from './features/shell/session-warning';
import { ConfirmHost } from './shared/components/confirm-host';
import { ToastHost } from './shared/components/toast-host';

@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, SessionWarning, ToastHost, ConfirmHost],
  template: `
    <router-outlet />
    <app-session-warning />
    <app-confirm-host />
    <app-toast-host />
  `,
})
export class App {
  constructor() {
    // Start the singletons that react to the session.
    inject(ThemeService);
    inject(AuthService);
    inject(SessionTimerService);
  }
}
