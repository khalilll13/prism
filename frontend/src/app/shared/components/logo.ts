import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** The Prism mark: one beam of patient data split into five screenings. */
@Component({
  selector: 'app-logo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true', style: 'display:inline-flex;line-height:0' },
  template: `<img [src]="large() ? 'brand/prism-mark.webp' : 'brand/prism-mark-160.png'" alt=""
                  [style.height.px]="size()" [style.width.px]="size() * 1.29" draggable="false" />`,
  styles: `img { object-fit: contain; user-select: none; }`,
})
export class Logo {
  /** Height in px. */
  readonly size = input(32);
  readonly large = input(false);
}
