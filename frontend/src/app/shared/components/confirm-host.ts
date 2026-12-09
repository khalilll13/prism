import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ConfirmService } from '../../core/ui/confirm.service';
import { ButtonDirective } from './button';
import { Dialog } from './dialog';
import { IconDisc } from './icon-disc';

@Component({
  selector: 'app-confirm-host',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Dialog, ButtonDirective, IconDisc],
  template: `
    @let c = confirm.current();
    <app-dialog [open]="!!c" [illustration]="!!c?.art" labelId="confirm-title" descId="confirm-msg" (dismiss)="confirm.answer(false)">
      @if (c) {
        @if (c.art) { <app-icon-disc dialog-art [name]="c.art" [size]="88" [tone]="c.tone === 'danger' ? 'warm' : 'tint'" /> }
        <h2 id="confirm-title" class="t">{{ c.title }}</h2>
        <p id="confirm-msg" class="m">{{ c.message }}</p>
        <div class="a">
          <button appButton variant="secondary" type="button" (click)="confirm.answer(false)">{{ c.cancelLabel ?? 'Cancel' }}</button>
          <button appButton [variant]="c.tone === 'danger' ? 'coral' : 'primary'" type="button" (click)="confirm.answer(true)" autofocus>
            {{ c.confirmLabel ?? 'Confirm' }}
          </button>
        </div>
      }
    </app-dialog>
  `,
  styles: `
    .t { text-align: center; }
    .m { text-align: center; color: var(--muted); margin: 10px 0 22px; }
    .a { display: flex; justify-content: center; gap: 10px; flex-wrap: wrap; }
  `,
})
export class ConfirmHost {
  protected readonly confirm = inject(ConfirmService);
}
