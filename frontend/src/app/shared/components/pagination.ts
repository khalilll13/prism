import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { Icon } from './icon';

@Component({
  selector: 'app-pagination',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  template: `
    @if (pages() > 1 || total() > 0) {
      <nav class="pg" aria-label="Pages">
        <span class="info">{{ from() }}–{{ to() }} of {{ total() }}</span>
        <div class="btns">
          <button type="button" class="b" [disabled]="page() === 0" (click)="pageChange.emit(page() - 1)" aria-label="Previous page">
            <app-icon name="arrow-left" [size]="16" />
          </button>
          <span class="cur" aria-live="polite">Page {{ page() + 1 }} of {{ pages() }}</span>
          <button type="button" class="b" [disabled]="page() >= pages() - 1" (click)="pageChange.emit(page() + 1)" aria-label="Next page">
            <app-icon name="arrow-right" [size]="16" />
          </button>
        </div>
      </nav>
    }
  `,
  styles: `
    .pg { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-top: 16px; font-size: 14px; color: var(--muted); flex-wrap: wrap; }
    .btns { display: flex; align-items: center; gap: 10px; }
    .cur { font-weight: 700; color: var(--ink); }
    .b { display: grid; place-items: center; width: 36px; height: 36px; border-radius: 50%; border: 0; background: var(--card-tint); color: var(--primary); cursor: pointer; }
    .b:hover:not(:disabled) { background: var(--line); }
    .b:disabled { opacity: .45; cursor: not-allowed; }
  `,
})
export class Pagination {
  readonly page = input.required<number>();
  readonly size = input.required<number>();
  readonly total = input.required<number>();
  readonly pageChange = output<number>();
  protected readonly pages = computed(() => Math.max(1, Math.ceil(this.total() / this.size())));
  protected readonly from = computed(() => (this.total() === 0 ? 0 : this.page() * this.size() + 1));
  protected readonly to = computed(() => Math.min(this.total(), (this.page() + 1) * this.size()));
}
