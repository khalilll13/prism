import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { AuthService } from '../../core/auth/auth.service';
import { APP_NAME, SESSION } from '../../core/config';
import { SessionTimerService } from '../../core/session/session-timer.service';
import { ButtonDirective } from '../../shared/components/button';
import { Dialog } from '../../shared/components/dialog';
import { IconDisc } from '../../shared/components/icon-disc';

@Component({
  selector: 'app-session-warning',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Dialog, IconDisc, ButtonDirective],
  template: `
    <app-dialog [open]="timer.warning()" [illustration]="true" labelId="idle-title" descId="idle-desc"
                (dismiss)="timer.stayActive()">
      <app-icon-disc dialog-art name="lock" [size]="96" />
      <h2 id="idle-title" class="title">Are you still there?</h2>
      <p id="idle-desc" class="desc">
        You haven’t used {{ appName }} for {{ minutes }} minutes. To protect patient data,
        you’ll be signed out in
      </p>
      <p class="count" aria-live="assertive" aria-atomic="true">
        <span class="num">{{ mmss() }}</span>
      </p>
      <div class="actions">
        <button appButton variant="secondary" type="button" (click)="auth.signOut('manual')">Sign out now</button>
        <button appButton type="button" (click)="timer.stayActive()" autofocus>Stay signed in</button>
      </div>
    </app-dialog>
  `,
  styles: `
    .title { text-align: center; }
    .desc { margin-top: 10px; text-align: center; color: var(--muted); }
    .count { display: flex; justify-content: center; margin: 14px 0 22px; }
    .num {
      font-size: 34px; font-weight: 800; color: var(--coral-text); font-variant-numeric: tabular-nums;
      background: var(--warm); padding: 4px 22px; border-radius: var(--r-pill);
    }
    .actions { display: flex; gap: 10px; justify-content: center; flex-wrap: wrap; }
  `,
})
export class SessionWarning {
  protected readonly timer = inject(SessionTimerService);
  protected readonly auth = inject(AuthService);
  protected readonly minutes = SESSION.idleMinutes;
  protected readonly appName = APP_NAME;
  protected readonly mmss = computed(() => {
    const s = this.timer.secondsLeft() ?? 0;
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  });
}
