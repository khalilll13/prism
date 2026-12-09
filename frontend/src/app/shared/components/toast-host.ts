import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ToastService } from '../../core/ui/toast.service';
import { Icon } from './icon';

@Component({
  selector: 'app-toast-host',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  template: `
    <div class="stack" role="region" aria-label="Notifications" aria-live="polite">
      @for (t of toasts.toasts(); track t.id) {
        <div class="toast" [attr.data-tone]="t.tone" [attr.role]="t.tone === 'error' ? 'alert' : 'status'">
          <app-icon [name]="t.tone === 'success' ? 'check' : t.tone === 'info' ? 'info' : 'alert'" [size]="18" [stroke]="2.3" />
          <span>{{ t.text }}</span>
          <button type="button" class="x" (click)="toasts.dismiss(t.id)" aria-label="Dismiss notification">
            <app-icon name="close" [size]="15" />
          </button>
        </div>
      }
    </div>
  `,
  styles: `
    .stack {
      position: fixed;
      z-index: 1000;
      bottom: 24px;
      left: 50%;
      transform: translateX(-50%);
      display: flex;
      flex-direction: column;
      gap: 10px;
      width: min(440px, calc(100vw - 32px));
      pointer-events: none;
    }
    .toast {
      pointer-events: auto;
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 12px 10px 12px 16px;
      border-radius: 18px;
      background: var(--primary);
      color: var(--on-primary);
      font-weight: 700;
      font-size: 14.5px;
      box-shadow: var(--shadow-float);
      animation: toast-in 0.28s var(--ease-out);
    }
    .toast[data-tone='warn'], .toast[data-tone='error'] { background: var(--coral); color: var(--on-coral); }
    .toast span { flex: 1; }
    .x {
      display: grid; place-items: center; width: 30px; height: 30px; border: 0; border-radius: 50%;
      background: transparent; color: inherit; cursor: pointer; opacity: 0.8;
    }
    .x:hover { opacity: 1; background: rgb(255 255 255 / 0.15); }
    @keyframes toast-in { from { opacity: 0; transform: translateY(12px) scale(0.97); } }
  `,
})
export class ToastHost {
  protected readonly toasts = inject(ToastService);
}
