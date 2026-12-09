import {
  ChangeDetectionStrategy, Component, ElementRef, effect, input, output, viewChild,
} from '@angular/core';

/**
 * Modal built on the native <dialog>: focus is trapped and restored by the browser,
 * Escape closes it (unless `dismissible` is false), and screen readers announce it.
 */
@Component({
  selector: 'app-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <dialog #dlg [style.width]="'min(' + width() + ', calc(100vw - 32px))'" [attr.aria-labelledby]="labelId()" [attr.aria-describedby]="descId()"
            (cancel)="onCancel($event)" (close)="closed.emit()">
      @if (illustration()) {
        <div class="dlg-art"><ng-content select="[dialog-art]" /></div>
      }
      <ng-content />
    </dialog>
  `,
  styles: `
    dialog {
      width: min(460px, calc(100vw - 32px));
      padding: var(--space-6);
      border: 0;
      border-radius: 24px;
      background: var(--float-surface);
      color: var(--ink);
      box-shadow: var(--shadow-float);
    }
    dialog[open] { animation: dlg-in 0.22s var(--ease-out); }
    dialog::backdrop { background: var(--scrim); backdrop-filter: blur(2px); }
    .dlg-art { display: flex; justify-content: center; margin-bottom: var(--space-4); }
    @keyframes dlg-in { from { opacity: 0; transform: translateY(8px) scale(0.98); } }
  `,
})
export class Dialog {
  readonly open = input(false);
  /** Wider dialogs, such as the document review: '880px'. */
  readonly width = input('460px');
  readonly dismissible = input(true);
  readonly illustration = input(false);
  readonly labelId = input<string | null>(null);
  readonly descId = input<string | null>(null);
  readonly closed = output<void>();
  readonly dismiss = output<void>();

  private readonly dlg = viewChild.required<ElementRef<HTMLDialogElement>>('dlg');

  constructor() {
    effect(() => {
      const el = this.dlg().nativeElement;
      if (this.open() && !el.open) el.showModal();
      if (!this.open() && el.open) el.close();
    });
  }

  protected onCancel(e: Event): void {
    e.preventDefault();
    if (this.dismissible()) this.dismiss.emit();
  }
}
