import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, output } from '@angular/core';
import { FieldValue, MeasuredValue, UserPreferences } from '../../core/api/models';
import { FieldDef } from '../../core/clinical/fields';
import { displaySpec, fromDisplay, toDisplay } from '../../core/clinical/units';
import { Icon } from '../../shared/components/icon';
import { AppDatePipe } from '../../shared/pipes/app-date.pipe';

/** Facts that don't go stale with time. */
const STABLE = new Set(['height', 'pregnancies', 'diabetes_family', 'skin_family_history', 'cad', 'diabetes_known', 'hypertension']);

export type FieldChange = { key: string; value: FieldValue | null; keepDate?: boolean; invalid?: boolean };

/**
 * One value in the visit form: the right control for its kind, the unit, the date it was
 * measured, one-click clear / "same today", hard range blocking and a soft warning.
 */
@Component({
  selector: 'app-value-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, AppDatePipe],
  host: {
    class: 'vf',
    '[id]': "'f-' + field().key",
    '[class.has-err]': '!!error()',
    '[class.has-warn]': '!!warning() && !error()',
    '[class.required]': 'required()',
  },
  template: `
    @let f = field();
    <div class="top">
      @if (f.kind === 'number' || f.kind === 'select') {
        <label class="lbl" [for]="'in-' + f.key">{{ f.label }}@if (required()) { <span class="req" title="Needed for a screening" aria-hidden="true">•</span> }</label>
      } @else {
        <span class="lbl" [id]="'lbl-' + f.key">{{ f.label }}@if (required()) { <span class="req" title="Needed for a screening" aria-hidden="true">•</span> }</span>
      }
      @if (mv(); as m) {
        <span class="date" [class.old]="isPrefilled()" [class.stale]="isStale()">
          {{ isPrefilled() ? 'from ' + (m.measuredAt | appDate) : 'this visit' }}
        </span>
      }
    </div>

    <div class="ctl">
      @switch (f.kind) {
        @case ('number') {
          <div class="num">
            <input class="input" [id]="'in-' + f.key" type="text" inputmode="decimal" autocomplete="off" [value]="raw()" [readonly]="readonly()"
                   [attr.aria-invalid]="!!error()" [attr.aria-describedby]="msgId()" (input)="onNumber($any($event.target).value)" />
            @if (spec()!.unit) { <span class="unit">{{ spec()!.unit }}</span> }
          </div>
        }
        @case ('select') {
          <select class="input" [id]="'in-' + f.key" [disabled]="readonly()" (change)="emit($any($event.target).value || null)">
            <option value="" [selected]="!mv()">Not recorded</option>
            @for (o of f.options; track o.value) { <option [value]="o.value" [selected]="mv()?.value === o.value">{{ o.label }}</option> }
          </select>
        }
        @case ('boolean') {
          <div class="seg-choice" role="radiogroup" [attr.aria-labelledby]="'lbl-' + f.key" [id]="'in-' + f.key" tabindex="-1">
            <button type="button" role="radio" [attr.aria-checked]="mv()?.value === true" [disabled]="readonly()" (click)="emit(true)">{{ f.yes ?? 'Yes' }}</button>
            <button type="button" role="radio" [attr.aria-checked]="mv()?.value === false" [disabled]="readonly()" (click)="emit(false)">{{ f.no ?? 'No' }}</button>
          </div>
        }
        @case ('score') {
          <div class="seg-choice" role="radiogroup" [attr.aria-labelledby]="'lbl-' + f.key" [id]="'in-' + f.key" tabindex="-1">
            @for (n of [0, 1, 2, 3]; track n) {
              <button type="button" role="radio" [attr.aria-checked]="mv()?.value === n" [disabled]="readonly()" (click)="emit(n)">{{ n }}</button>
            }
          </div>
        }
      }
      @if (!readonly() && mv()) {
        @if (isPrefilled()) {
          <button type="button" class="mini" (click)="sameToday()" [attr.aria-label]="'Same value measured today: ' + f.label" title="Same value today">
            <app-icon name="check" [size]="15" [stroke]="2.4" />
          </button>
        }
        <button type="button" class="mini" (click)="clear()" [attr.aria-label]="'Clear ' + f.label" title="Clear">
          <app-icon name="close" [size]="15" [stroke]="2.2" />
        </button>
      }
    </div>

    @if (error()) {
      <p class="msg err" [id]="'msg-' + f.key" role="alert"><app-icon name="alert" [size]="14" /> {{ error() }}</p>
    } @else if (warning()) {
      <p class="msg warn" [id]="'msg-' + f.key"><app-icon name="info" [size]="14" /> {{ warning() }}</p>
    }
  `,
  styleUrl: './value-field.scss',
})
export class ValueField {
  readonly field = input.required<FieldDef>();
  readonly mv = input<MeasuredValue | undefined>(undefined);
  readonly visitStart = input.required<string>();
  readonly prefs = input.required<UserPreferences>();
  readonly unitOverride = input<string | undefined>(undefined);
  readonly readonly = input(false);
  readonly required = input(false);
  readonly changed = output<FieldChange>();

  protected readonly spec = computed(() => {
    const f = this.field();
    return f.kind === 'number' ? displaySpec(f, this.prefs(), this.unitOverride()) : null;
  });

  /** Text shown in a number input; follows the stored value and the unit. */
  protected readonly raw = linkedSignal<{ m: MeasuredValue | undefined; u: string | undefined }, string>({
    source: () => ({ m: this.mv(), u: this.unitOverride() }),
    computation: (src, prev) => {
      const f = this.field();
      if (!src.m || f.kind !== 'number') return '';
      const shown = toDisplay(f.key, Number(src.m.value), this.prefs(), src.u);
      // Keep what the user is typing ("1." or "1,5") when it already means this value.
      if (prev && prev.source.u === src.u && Number(prev.value.trim().replace(',', '.')) === shown) return prev.value;
      return String(shown);
    },
  });
  protected readonly error = linkedSignal<string | null>(() => {
    this.mv();
    this.unitOverride();
    return null;
  });

  protected readonly isPrefilled = computed(() => {
    const m = this.mv();
    return !!m && m.measuredAt.slice(0, 10) < this.visitStart().slice(0, 10);
  });
  protected readonly isStale = computed(() => {
    const m = this.mv();
    return !!m && !STABLE.has(this.field().key) && Date.now() - new Date(m.measuredAt).getTime() > 180 * 86_400_000;
  });

  protected readonly warning = computed(() => {
    const f = this.field();
    const m = this.mv();
    if (f.kind !== 'number' || !m) return null;
    const s = this.spec()!;
    const v = toDisplay(f.key, Number(m.value), this.prefs(), this.unitOverride());
    if (v < s.normal[0]) return `Lower than usual (usual ${s.normal[0]}–${s.normal[1]}${s.unit ? ' ' + s.unit : ''}). Check it’s right.`;
    if (v > s.normal[1]) return `Higher than usual (usual ${s.normal[0]}–${s.normal[1]}${s.unit ? ' ' + s.unit : ''}). Check it’s right.`;
    if (this.isStale()) return 'Measured more than 6 months ago. Consider measuring again.';
    return null;
  });

  protected msgId(): string | null {
    return this.error() || this.warning() ? 'msg-' + this.field().key : null;
  }

  protected onNumber(text: string): void {
    this.raw.set(text);
    const f = this.field();
    if (f.kind !== 'number') return;
    const t = text.trim().replace(',', '.');
    if (t === '') {
      this.error.set(null);
      this.changed.emit({ key: f.key, value: null });
      return;
    }
    const n = Number(t);
    const s = this.spec()!;
    if (!/^-?(\d+\.?\d*|\.\d+)$/.test(t) || isNaN(n)) {
      this.error.set('Enter a number.');
      this.changed.emit({ key: f.key, value: null, invalid: true });
      return;
    }
    if (n < s.hard[0] || n > s.hard[1]) {
      this.error.set(`${n}${s.unit ? ' ' + s.unit : ''} is not possible. Allowed: ${s.hard[0]}–${s.hard[1]}.`);
      this.changed.emit({ key: f.key, value: null, invalid: true });
      return;
    }
    this.error.set(null);
    this.changed.emit({ key: f.key, value: fromDisplay(f.key, n, this.prefs(), this.unitOverride()) });
  }

  protected emit(v: FieldValue | null): void {
    const f = this.field();
    if (this.readonly()) return;
    if (v !== null && this.mv()?.value === v && !this.isPrefilled()) return;
    this.changed.emit({ key: f.key, value: v });
  }
  protected clear(): void {
    this.raw.set('');
    this.error.set(null);
    this.changed.emit({ key: this.field().key, value: null });
  }
  protected sameToday(): void {
    const m = this.mv();
    if (m) this.changed.emit({ key: this.field().key, value: m.value });
  }
}
