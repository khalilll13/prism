import { ChangeDetectionStrategy, Component, computed, effect, input, output, signal, untracked } from '@angular/core';
import { Extraction, FieldValue, ImportInfo, Patient, Sex, VisitValues } from '../../core/api/models';
import { FIELD_BY_KEY, FIELDS, FieldDef, SECTION_LABELS } from '../../core/clinical/fields';
import { ButtonDirective } from '../../shared/components/button';
import { Dialog } from '../../shared/components/dialog';
import { Icon } from '../../shared/components/icon';
import { IconDisc } from '../../shared/components/icon-disc';

/** What the GP confirmed on the review screen. */
export interface ReviewedImport {
  values: VisitValues;
  info: ImportInfo;
  /** Import from the patient list: the patient to create, or the existing one to use. */
  patient?: Pick<Patient, 'firstName' | 'lastName' | 'dateOfBirth' | 'sex'>;
  existingPatientId?: string | null;
}

interface Row {
  key: string;
  def: FieldDef;
  value: FieldValue | null;
  original: FieldValue;
  confidence: number;
  sourceText: string;
  convertedFrom?: string;
  measuredAt: string | null;
  use: boolean;
}

const LOW_CONFIDENCE = 0.8;

/** A value as the visit form keeps it: the choices are text ("1.010"), the yes/no a boolean. */
function asFormValue(def: FieldDef, value: FieldValue): FieldValue {
  if (def.kind === 'select') {
    const exact = def.options.find((o) => o.value === String(value));
    if (exact) return exact.value;
    const n = Number(value);
    if (!Number.isNaN(n) && def.options.every((o) => !Number.isNaN(Number(o.value)))) {
      return def.options.reduce((best, o) => (Math.abs(Number(o.value) - n) < Math.abs(Number(best.value) - n) ? o : best)).value;
    }
    return String(value);
  }
  if (def.kind === 'boolean') return value === true || value === 'true' || value === 1 || value === 'yes';
  if (def.kind === 'score' || def.kind === 'number') return Number(value);
  return value;
}
const SOURCE_TEXT: Record<Extraction['source'], string> = {
  prism: 'Prism document: the exact data inside the PDF was read. No OCR.',
  'prism-qr': 'Prism document: the exact data in its QR code was read. No OCR.',
  'pdf-text': 'Lab PDF: the text of the document was read.',
  ocr: 'Photo or scan: read with OCR. Check every value against the document.',
};

/**
 * The review screen for an imported document. Every value found is shown with the line it was read from
 * and how sure the reader is. The GP edits, accepts or discards each one; nothing is saved before "Add".
 * The same range checks as the visit form apply.
 */
@Component({
  selector: 'app-import-review',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Dialog, ButtonDirective, Icon, IconDisc],
  template: `
    <app-dialog [open]="!!extraction()" width="900px" labelId="imp-title" (dismiss)="cancel.emit()">
      @if (extraction(); as x) {
        <div class="head">
          <app-icon-disc name="specimen-tube" [size]="60" />
          <div class="ht">
            <p class="lbl">Review before adding</p>
            <h2 id="imp-title">{{ x.documentName }}</h2>
            <p class="muted small">{{ sourceText[x.source] }}</p>
          </div>
        </div>

        @if (x.warnings.length) {
          <ul class="warns" role="list">
            @for (w of x.warnings; track $index) {
              <li><app-icon name="alert" [size]="16" /><span>{{ w }}</span></li>
            }
          </ul>
        }

        @if (mode() === 'new') {
          <section class="who">
            <h3>Patient</h3>
            @if (x.match; as m) {
              <div class="banner banner-info">
                <app-icon name="info" [size]="18" />
                <span><strong>{{ m.firstName }} {{ m.lastName }}</strong> ({{ m.fileNumber }}) is already in your patients.
                  The values will go into a new visit in their file.</span>
              </div>
              <label class="chk"><input type="checkbox" [checked]="useExisting()" (change)="useExisting.set($any($event.target).checked)" />
                Use {{ m.firstName }} {{ m.lastName }}’s file (untick to create a new patient)</label>
            }
            @if (!x.match || !useExisting()) {
              <div class="pgrid">
                <div class="field"><label for="ip-first">First name</label>
                  <input id="ip-first" class="input" [value]="first()" (input)="first.set($any($event.target).value)" /></div>
                <div class="field"><label for="ip-last">Last name</label>
                  <input id="ip-last" class="input" [value]="last()" (input)="last.set($any($event.target).value)" /></div>
                <div class="field"><label for="ip-dob">Date of birth</label>
                  <input id="ip-dob" class="input" type="date" [value]="dob()" (change)="dob.set($any($event.target).value)" /></div>
                <div class="field"><label for="ip-sex">Sex</label>
                  <select id="ip-sex" class="input" [value]="sex()" (change)="sex.set($any($event.target).value)">
                    <option value="">Choose…</option><option value="female">Female</option><option value="male">Male</option>
                  </select></div>
              </div>
              @if (patientProblem()) { <p class="err small">{{ patientProblem() }}</p> }
            }
          </section>
        }

        <div class="when">
          <label for="ip-date">Measured on</label>
          <input id="ip-date" class="input" type="date" [value]="collected()" [max]="today" (change)="collected.set($any($event.target).value)" />
          <span class="muted small">{{ x.collectedAt ? 'From the document.' : 'Not found on the document: check it.' }}</span>
        </div>

        @if (!rows().length) {
          <p class="empty muted">No values for the visit form were found in this document.</p>
        } @else {
          <div class="tbl" role="table" aria-label="Values found">
            <div class="tr th" role="row">
              <span role="columnheader">Use</span><span role="columnheader">Value</span>
              <span role="columnheader">Read from the document</span><span role="columnheader">Check</span>
            </div>
            @for (r of rows(); track r.key) {
              @let problem = problemOf(r);
              <div class="tr" role="row" [class.off]="!r.use" [class.flag]="flagged(r)">
                <span role="cell">
                  <input type="checkbox" [checked]="r.use" [disabled]="!!problem" (change)="toggle(r.key, $any($event.target).checked)"
                         [attr.aria-label]="'Use ' + r.def.label" />
                </span>
                <span role="cell" class="val">
                  <span class="fl">{{ r.def.label }}</span>
                  <span class="fi">
                    @switch (r.def.kind) {
                      @case ('number') {
                        <input class="input sm" type="number" [step]="$any(r.def).step" [value]="r.value ?? ''"
                               (input)="edit(r.key, $any($event.target).value)" [attr.aria-label]="r.def.label" />
                        <span class="u">{{ $any(r.def).unit }}</span>
                      }
                      @case ('select') {
                        <select class="input sm" (change)="editRaw(r.key, $any($event.target).value)" [attr.aria-label]="r.def.label">
                          @for (o of $any(r.def).options; track o.value) { <option [value]="o.value" [selected]="o.value === r.value">{{ o.label }}</option> }
                        </select>
                      }
                      @case ('boolean') {
                        <select class="input sm" (change)="editRaw(r.key, $any($event.target).value === 'yes')" [attr.aria-label]="r.def.label">
                          <option value="yes" [selected]="!!r.value">Yes</option><option value="no" [selected]="!r.value">No</option>
                        </select>
                      }
                      @case ('score') {
                        <select class="input sm" (change)="editRaw(r.key, +$any($event.target).value)" [attr.aria-label]="r.def.label">
                          @for (n of [0, 1, 2, 3]; track n) { <option [value]="n" [selected]="n === +(r.value ?? -1)">{{ n }}</option> }
                        </select>
                      }
                    }
                  </span>
                  @if (r.value !== r.original) { <span class="edited small">Edited (read as {{ r.original }})</span> }
                </span>
                <span role="cell" class="src">
                  <code>{{ r.sourceText }}</code>
                  @if (r.convertedFrom) { <span class="small muted">Converted from {{ r.convertedFrom }}</span> }
                  @if (r.measuredAt && x.source.startsWith('prism')) { <span class="small muted">Measured {{ r.measuredAt.slice(0, 10) }}</span> }
                </span>
                <span role="cell" class="chkc">
                  @if (problem) {
                    <span class="mark bad"><app-icon name="alert" [size]="14" /> {{ problem }}</span>
                  } @else if (r.confidence >= 0.99) {
                    <span class="mark ok"><app-icon name="check" [size]="14" [stroke]="2.6" /> Exact</span>
                  } @else if (r.confidence < lowConfidence) {
                    <span class="mark warn"><app-icon name="alert" [size]="14" /> Hard to read</span>
                  } @else {
                    <span class="mark ok"><app-icon name="check" [size]="14" [stroke]="2.6" /> Clear</span>
                  }
                  @if (!problem && unusual(r)) { <span class="small muted">Outside the usual range</span> }
                </span>
              </div>
            }
          </div>
        }

        <p class="foot muted small">
          {{ acceptedCount() }} of {{ rows().length }} values will be added{{ mode() === 'visit' ? ' to this visit' : '' }}.
          Values already in the visit are replaced. Nothing is saved until you confirm, and the document itself is not kept.
        </p>
        <div class="dialog-actions">
          <button appButton variant="secondary" type="button" (click)="cancel.emit()">Discard</button>
          <button appButton type="button" [disabled]="!canConfirm()" (click)="confirm()">
            {{ mode() === 'new' ? (useExisting() && x.match ? 'Add to their file' : 'Create patient and add values') : 'Add ' + acceptedCount() + ' values' }}
          </button>
        </div>
      }
    </app-dialog>
  `,
  styles: `
    .head { display: flex; gap: var(--space-4); align-items: center; margin-bottom: var(--space-4); }
    .head h2 { margin: 2px 0; font-size: 1.25rem; word-break: break-all; }
    .lbl { margin: 0; font-size: 0.75rem; font-weight: 800; letter-spacing: 0.06em; text-transform: uppercase; color: var(--accent); }
    .warns { list-style: none; margin: 0 0 var(--space-4); padding: var(--space-3) var(--space-4); border-radius: 14px;
             background: var(--risk-moderate-bg); color: var(--risk-moderate-fg); display: grid; gap: 6px; font-size: 0.875rem; }
    .warns li { display: flex; gap: 8px; align-items: flex-start; }
    .who { margin-bottom: var(--space-4); }
    .who h3 { font-size: 1rem; margin: 0 0 var(--space-2); }
    .pgrid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: var(--space-3); }
    .chk { display: flex; gap: 8px; align-items: center; margin: var(--space-2) 0; }
    .err { color: var(--risk-high-fg); margin: 4px 0 0; }
    .when { display: flex; gap: var(--space-3); align-items: center; margin-bottom: var(--space-3); flex-wrap: wrap; }
    .when label { font-weight: 700; }
    .when .input { width: auto; }
    .tbl { display: grid; border: 1px solid var(--line); border-radius: 16px; overflow: hidden; max-height: 46vh; overflow-y: auto; }
    .tr { display: grid; grid-template-columns: 44px minmax(0, 1.25fr) minmax(0, 1.2fr) 150px; gap: var(--space-3);
          align-items: center; padding: 10px var(--space-3); border-top: 1px solid var(--line); }
    .tr.th { border-top: 0; background: var(--card-tint); font-size: 0.75rem; font-weight: 800; color: var(--muted); position: sticky; top: 0; z-index: 1; }
    .tr.flag { background: color-mix(in srgb, var(--coral) 10%, transparent); }
    .tr.off { opacity: 0.55; }
    .val { display: grid; gap: 4px; }
    .fl { font-weight: 700; font-size: 0.875rem; }
    .fi { display: flex; gap: 6px; align-items: center; }
    .input.sm { padding: 6px 10px; min-height: 0; width: 120px; }
    .u { color: var(--muted); font-size: 0.8125rem; }
    .edited { color: var(--accent); }
    .src { display: grid; gap: 2px; min-width: 0; }
    .src code { font-size: 0.75rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: var(--muted); }
    .chkc { display: grid; gap: 2px; }
    .mark { display: inline-flex; gap: 4px; align-items: center; font-size: 0.8125rem; font-weight: 700; }
    .mark.ok { color: var(--risk-low-fg); }
    .mark.warn { color: var(--risk-moderate-fg); }
    .mark.bad { color: var(--risk-high-fg); }
    .empty { padding: var(--space-5); text-align: center; }
    .foot { margin: var(--space-3) 0 0; }
    @media (max-width: 720px) {
      .pgrid { grid-template-columns: 1fr 1fr; }
      .tr { grid-template-columns: 36px 1fr; }
      .tr .src, .tr .chkc { grid-column: 2; }
      .tr.th span:nth-child(n + 3) { display: none; }
    }
  `,
})
export class ImportReview {
  readonly extraction = input<Extraction | null>(null);
  /** 'visit': adding to an open visit. 'new': from the patient list (create or pick the patient). */
  readonly mode = input<'visit' | 'new'>('visit');
  readonly patientSex = input<Sex | null>(null);
  readonly confirmed = output<ReviewedImport>();
  readonly cancel = output<void>();

  protected readonly sourceText = SOURCE_TEXT;
  protected readonly lowConfidence = LOW_CONFIDENCE;
  protected readonly today = new Date().toISOString().slice(0, 10);
  protected readonly rows = signal<Row[]>([]);
  protected readonly collected = signal('');
  protected readonly useExisting = signal(true);
  protected readonly first = signal('');
  protected readonly last = signal('');
  protected readonly dob = signal('');
  protected readonly sex = signal<Sex | ''>('');

  protected readonly acceptedCount = computed(() => this.rows().filter((r) => r.use && !this.problemOf(r)).length);
  protected readonly patientProblem = computed(() => {
    if (this.mode() !== 'new' || (this.extraction()?.match && this.useExisting())) return null;
    if (!this.first().trim() || !this.last().trim() || !this.dob() || !this.sex()) return 'Fill in the name, date of birth and sex to create the patient.';
    if (this.dob() > this.today) return 'The date of birth is in the future.';
    return null;
  });
  protected readonly canConfirm = computed(() =>
    !this.patientProblem() && (this.acceptedCount() > 0 || this.mode() === 'new') && !!this.collected());

  constructor() {
    effect(() => {
      const x = this.extraction();
      if (!x) return;
      untracked(() => this.reset(x));
    });
  }

  private reset(x: Extraction): void {
    const order = new Map(FIELDS.map((f, i) => [f.key, i]));
    const sex = this.mode() === 'new' ? (x.match?.sex ?? x.patient?.sex ?? null) : this.patientSex();
    this.rows.set(
      Object.entries(x.values)
        .filter(([key]) => FIELD_BY_KEY[key] && !(FIELD_BY_KEY[key].onlyFor && sex && FIELD_BY_KEY[key].onlyFor !== sex))
        .sort(([a], [b]) => (order.get(a) ?? 0) - (order.get(b) ?? 0))
        .map(([key, f]) => {
          const value = asFormValue(FIELD_BY_KEY[key], f.value);
          const row: Row = { key, def: FIELD_BY_KEY[key], value, original: value, confidence: f.confidence,
                             sourceText: f.sourceText, convertedFrom: f.convertedFrom, measuredAt: f.measuredAt, use: true };
          row.use = !this.problemOf(row);
          return row;
        }),
    );
    this.collected.set((x.collectedAt ?? this.today).slice(0, 10));
    this.useExisting.set(true);
    this.first.set(x.patient?.firstName ?? '');
    this.last.set(x.patient?.lastName ?? '');
    this.dob.set(x.patient?.dateOfBirth ?? '');
    this.sex.set(x.patient?.sex ?? '');
  }

  /** A value the form would refuse (empty or impossible): it can't be added until corrected. */
  protected problemOf(r: Row): string | null {
    if (r.value === null || r.value === '') return 'Empty';
    if (r.def.kind === 'number') {
      const n = Number(r.value);
      if (Number.isNaN(n)) return 'Not a number';
      if (n < r.def.hard[0] || n > r.def.hard[1]) return `Not possible (${r.def.hard[0]}–${r.def.hard[1]})`;
    }
    return null;
  }

  protected unusual(r: Row): boolean {
    return r.def.kind === 'number' && (Number(r.value) < r.def.normal[0] || Number(r.value) > r.def.normal[1]);
  }

  protected flagged(r: Row): boolean {
    return !!this.problemOf(r) || r.confidence < LOW_CONFIDENCE || r.value !== r.original;
  }

  protected toggle(key: string, use: boolean): void {
    this.rows.update((rows) => rows.map((r) => (r.key === key ? { ...r, use } : r)));
  }

  protected edit(key: string, text: string): void {
    this.editRaw(key, text === '' ? null : Number(text));
  }

  protected editRaw(key: string, value: FieldValue | null): void {
    this.rows.update((rows) => rows.map((r) => {
      if (r.key !== key) return r;
      const next = { ...r, value };
      // a corrected value is used again; an impossible one is not
      return { ...next, use: !this.problemOf(next) };
    }));
  }

  protected confirm(): void {
    const x = this.extraction()!;
    // Each value gets its own date when the document has one (Prism documents), otherwise the collection date.
    const collectedAt = new Date(`${this.collected()}T08:00:00`).toISOString();
    const values: VisitValues = {};
    let accepted = 0;
    for (const r of this.rows()) {
      if (!r.use || this.problemOf(r)) continue;
      const own = r.measuredAt && x.source.startsWith('prism') ? new Date(`${r.measuredAt.slice(0, 10)}T08:00:00`).toISOString() : collectedAt;
      values[r.key] = { value: r.value as FieldValue, measuredAt: own };
      accepted++;
    }
    const out: ReviewedImport = {
      values,
      info: { documentName: x.documentName, source: x.source, accepted, discarded: this.rows().length - accepted },
    };
    if (this.mode() === 'new') {
      out.existingPatientId = x.match && this.useExisting() ? x.match.id : null;
      out.patient = { firstName: this.first().trim(), lastName: this.last().trim(), dateOfBirth: this.dob(), sex: this.sex() as Sex };
    }
    this.confirmed.emit(out);
  }

  protected readonly sectionLabels = SECTION_LABELS;
}
