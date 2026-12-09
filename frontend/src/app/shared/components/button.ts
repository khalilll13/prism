import { Directive, computed, input } from '@angular/core';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'coral' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

/**
 * <button appButton variant="coral" size="lg">…</button>
 * Styles live in styles/_buttons.scss so the same look works on links.
 */
@Directive({
  selector: 'button[appButton], a[appButton]',
  host: {
    '[class]': 'classes()',
    '[attr.aria-busy]': 'loading() || null',
  },
})
export class ButtonDirective {
  readonly variant = input<ButtonVariant>('primary');
  readonly size = input<ButtonSize>('md');
  readonly round = input(false);
  readonly block = input(false);
  readonly loading = input(false);

  protected readonly classes = computed(() =>
    [
      'btn',
      this.variant() !== 'primary' ? `btn-${this.variant()}` : '',
      this.size() !== 'md' ? `btn-${this.size()}` : '',
      this.round() ? 'btn-round' : '',
      this.block() ? 'btn-block' : '',
    ]
      .filter(Boolean)
      .join(' '),
  );
}
