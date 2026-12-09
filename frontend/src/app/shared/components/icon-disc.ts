import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { ILLUSTRATIONS, IllustrationName, illustrationSrc } from '../../core/ui/illustrations';

/**
 * Round tinted disc with a folded-paper illustration on it.
 * In dark mode the disc keeps the illustrations' soft shadows visible.
 */
@Component({
  selector: 'app-icon-disc',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'app-icon-disc',
    '[attr.data-tone]': 'tone()',
    '[style.--disc-size.px]': 'size()',
  },
  template: `
    <img [src]="src()" [alt]="label() ?? ''" [attr.aria-hidden]="label() ? null : 'true'"
         [attr.loading]="size() >= 96 ? 'eager' : 'lazy'" decoding="async" draggable="false" />
  `,
  styles: `
    :host {
      --disc-size: 56px;
      flex: none;
      display: grid;
      place-items: center;
      width: var(--disc-size);
      height: var(--disc-size);
      border-radius: 50%;
      background: var(--disc-illustration-bg);
    }
    :host([data-tone='card']) { background: var(--card); }
    :host([data-tone='warm']) { background: var(--warm); }
    :host([data-tone='surface']) { background: var(--surface); }
    :host([data-tone='none']) { background: transparent; }
    img {
      width: calc(var(--disc-size) * 0.66);
      height: calc(var(--disc-size) * 0.66);
      object-fit: contain;
      filter: drop-shadow(0 2px 3px rgb(43 29 51 / 0.12));
      user-select: none;
    }
  `,
})
export class IconDisc {
  readonly name = input.required<IllustrationName>();
  readonly size = input(56);
  readonly tone = input<'tint' | 'card' | 'warm' | 'surface' | 'none'>('tint');
  /** Accessible label; omit when the illustration is decorative. */
  readonly label = input<string | null>(null);
  protected readonly src = computed(() => illustrationSrc(this.name()));
  static readonly names = Object.keys(ILLUSTRATIONS) as IllustrationName[];
}
