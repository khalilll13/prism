import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { toApiError } from '../../core/api/api';
import { Api, PatientRow, ReferralRow } from '../../core/api/api.service';
import { FieldValue, Screening, Visit, VisitValues } from '../../core/api/models';
import { AuthService } from '../../core/auth/auth.service';
import { ACTION_LABEL, reasonText, resultSummary } from '../../core/clinical/actions';
import { readinessFor } from '../../core/clinical/derived';
import { FIELDS, FieldSection, SCREENING_INPUTS, SECTION_LABELS, inputsFor } from '../../core/clinical/fields';
import { altUnits, formatValue } from '../../core/clinical/units';
import { DISEASES, Disease, RISK_LABELS } from '../../core/config';
import { DISEASE_LABEL, IllustrationName } from '../../core/ui/illustrations';
import { PrintService, esc } from '../../core/ui/print.service';
import { ToastService } from '../../core/ui/toast.service';
import { environment } from '../../../environments/environment';
import { Extraction } from '../../core/api/models';
import { ImportReview, ReviewedImport } from '../documents/import-review';
import { ButtonDirective } from '../../shared/components/button';
import { Card } from '../../shared/components/card';
import { Dialog } from '../../shared/components/dialog';
import { Icon } from '../../shared/components/icon';
import { IconDisc } from '../../shared/components/icon-disc';
import { Pill } from '../../shared/components/pill';
import { RiskBadge } from '../../shared/components/risk-badge';
import { ErrorState, Skeleton } from '../../shared/components/states';
import { AppDatePipe } from '../../shared/pipes/app-date.pipe';
import { ActionDialog, ActionRequest } from './action-dialog';
import { CardAction, ScreeningCard } from './screening-card';
import { FieldChange, ValueField } from './value-field';

const SECTION_ART: Record<FieldSection, IllustrationName> = {
  vitals: 'pulse-strip', sugar: 'pancreas', kidney: 'kidneys', liver: 'liver', heart: 'heart', skin: 'skin',
};
const AUTOSAVE_MS = 2500;

@Component({
  selector: 'app-visit-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink, ButtonDirective, Card, Dialog, Icon, IconDisc, Pill, RiskBadge, ErrorState, Skeleton, AppDatePipe,
    ValueField, ScreeningCard, ActionDialog, ImportReview,
  ],
  templateUrl: './visit-page.html',
  styleUrl: './visit-page.scss',
})
export class VisitPage {
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly printer = inject(PrintService);
  protected readonly auth = inject(AuthService);
  readonly id = input.required<string>();

  protected readonly visit = signal<Visit | null>(null);
  protected readonly patient = signal<PatientRow | null>(null);
  protected readonly values = signal<VisitValues>({});
  protected readonly results = signal<Screening[]>([]);
  protected readonly referrals = signal<ReferralRow[]>([]);
  protected readonly error = signal<string | null>(null);
  protected readonly invalid = signal<Set<string>>(new Set());
  protected readonly changedAt = signal<Record<string, string>>({});
  protected readonly saveState = signal<'saved' | 'dirty' | 'saving' | 'error'>('saved');
  protected readonly savedAt = signal<string | null>(null);
  protected readonly importing = signal(false);
  protected readonly exporting = signal(false);
  protected readonly extraction = signal<Extraction | null>(null);
  protected readonly running = signal<Set<Disease>>(new Set());
  protected readonly unitOverride = signal<Record<string, string>>({});
  protected readonly action = signal<ActionRequest | null>(null);
  protected readonly closing = signal(false);
  protected readonly closeBusy = signal(false);
  private saveTimer: ReturnType<typeof setTimeout> | null = null;

  protected readonly prefs = computed(() => this.auth.user()!.preferences);
  protected readonly readonly = computed(() => this.visit()?.status === 'closed');
  protected readonly sectionLabels = SECTION_LABELS;
  protected readonly sectionArt = SECTION_ART;
  protected readonly shortLabels: Record<FieldSection, string> = { vitals: 'Vitals', sugar: 'Sugar', kidney: 'Kidney', liver: 'Liver', heart: 'Heart', skin: 'Skin' };
  protected readonly diseases = DISEASES;
  protected readonly actionLabel = ACTION_LABEL;
  protected readonly diseaseLabel = DISEASE_LABEL;
  /** Values a screening needs for this patient (men: no diabetes model inputs). */
  protected readonly required = computed(() => new Set(DISEASES.flatMap((d) =>
    d === 'diabetes' && this.patient()?.sex === 'male' ? [] : SCREENING_INPUTS[d].required)));
  protected readonly diabetesNote = computed(() => this.patient()?.sex === 'male'
    ? 'Men: guideline check on HbA1c, fasting glucose or the 2-hour glucose. Prism’s diabetes model was trained on women only.' : null);

  protected readonly sections = computed(() =>
    (Object.keys(SECTION_LABELS) as FieldSection[]).map((s) => {
      const fields = FIELDS.filter((f) => f.section === s && (!f.onlyFor || f.onlyFor === this.patient()?.sex));
      const filled = fields.filter((f) => this.values()[f.key] && !this.invalid().has(f.key)).length;
      const unitKey = s === 'sugar' ? 'fasting_glucose' : s === 'kidney' ? 'serum_creatinine' : null;
      return { id: s, fields, filled, unitKey, units: unitKey ? altUnits(unitKey) : null };
    }),
  );

  /** Values the screenings can use: invalid entries count as missing. */
  private readonly usable = computed(() => {
    const v = { ...this.values() };
    for (const k of this.invalid()) delete v[k];
    return v;
  });
  protected readonly readiness = computed(() => DISEASES.map((d) => readinessFor(d, this.usable(), this.patient()?.sex ?? null)));
  protected readonly readyCount = computed(() => this.readiness().filter((r) => r.state === 'ready').length);
  protected readonly resultFor = computed(() => {
    const m = new Map<Disease, Screening>();
    for (const s of this.results()) if (!m.has(s.disease) || m.get(s.disease)!.createdAt < s.createdAt) m.set(s.disease, s);
    return m;
  });
  protected readonly referralFor = computed(() => new Map(this.referrals().filter((r) => r.screeningId).map((r) => [r.screeningId!, r])));
  protected readonly staleFor = computed(() => {
    const out = new Set<Disease>();
    for (const [d, s] of this.resultFor()) {
      const keys = inputsFor(d, this.patient()?.sex ?? null);
      if (keys.some((k) => (this.changedAt()[k] ?? '') > s.createdAt)) out.add(d);
    }
    return out;
  });
  protected readonly highUnactioned = computed(() => [...this.resultFor().values()].filter((s) => s.level === 'high' && !s.action));

  constructor() {
    effect(() => {
      this.id();
      untracked(() => void this.load());
    });
    inject(DestroyRef).onDestroy(() => {
      if (this.saveTimer) clearTimeout(this.saveTimer);
      if (this.saveState() === 'dirty') void this.save(true);
    });
  }

  async load(): Promise<void> {
    this.error.set(null);
    try {
      const v = await this.api.visit(this.id());
      const [p, results, refs] = await Promise.all([
        this.api.patient(v.patientId), this.api.visitScreenings(v.id), this.api.referrals({ patientId: v.patientId, size: 100 }),
      ]);
      this.visit.set(v);
      this.patient.set(p);
      this.values.set(v.values);
      this.results.set(results);
      this.referrals.set(refs.items);
      this.savedAt.set(v.updatedAt);
      this.saveState.set('saved');
    } catch (e) {
      this.error.set(toApiError(e).message);
    }
  }

  // ---------- values

  protected onChange(c: FieldChange): void {
    if (this.readonly()) return;
    const inv = new Set(this.invalid());
    if (c.invalid) {
      inv.add(c.key);
      this.invalid.set(inv);
      return; // impossible value: blocked, nothing stored
    }
    inv.delete(c.key);
    this.invalid.set(inv);
    const now = new Date().toISOString();
    this.values.update((vs) => {
      const next = { ...vs };
      if (c.value === null) delete next[c.key];
      else next[c.key] = { value: c.value as FieldValue, measuredAt: now };
      return next;
    });
    this.changedAt.update((m) => ({ ...m, [c.key]: now }));
    this.markDirty();
  }

  private markDirty(): void {
    this.saveState.set('dirty');
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => void this.save(true), AUTOSAVE_MS);
  }

  async save(auto = false): Promise<boolean> {
    const v = this.visit();
    if (!v || this.readonly()) return true;
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveState.set('saving');
    try {
      const saved = await this.api.saveVisit(v.id, this.usable());
      this.savedAt.set(saved.updatedAt);
      if (this.saveState() === 'saving') this.saveState.set('saved');
      if (!auto) this.toast.show('Visit saved as a draft.');
      return true;
    } catch (e) {
      this.saveState.set('error');
      if (!auto) this.toast.show(toApiError(e).message, 'error');
      return false;
    }
  }

  // ---------- documents

  /** Reads the chosen document; its values open on the review screen. Nothing is saved yet. */
  protected async onFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    this.importing.set(true);
    try {
      this.extraction.set(await this.api.importIntoVisit(this.visit()!.id, file));
    } catch (e) {
      this.toast.show(toApiError(e).message, 'error');
    } finally {
      this.importing.set(false);
    }
  }

  /** The GP confirmed the values: they replace the visit's values and the import goes into the history. */
  protected async onReviewed(r: ReviewedImport): Promise<void> {
    this.extraction.set(null);
    const keys = Object.keys(r.values);
    this.values.update((vs) => ({ ...vs, ...r.values }));
    this.changedAt.update((m) => ({ ...m, ...Object.fromEntries(keys.map((k) => [k, r.values[k]!.measuredAt])) }));
    const inv = new Set(this.invalid());
    keys.forEach((k) => inv.delete(k));
    this.invalid.set(inv);
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveState.set('saving');
    try {
      const saved = await this.api.saveVisit(this.visit()!.id, this.usable(), r.info);
      this.savedAt.set(saved.updatedAt);
      this.saveState.set('saved');
      this.toast.show(`${keys.length} value${keys.length === 1 ? '' : 's'} added from ${r.info.documentName}.`);
    } catch (e) {
      this.saveState.set('error');
      this.toast.show(toApiError(e).message, 'error');
    }
  }

  /** The visit summary as a PDF, with its data inside so it can be imported back exactly. */
  protected async exportPdf(): Promise<void> {
    if (environment.useMockApi) {
      this.printSummary();   // the demo without a server has no PDF service
      return;
    }
    if (this.saveState() !== 'saved' && !(await this.save(true))) return;
    this.exporting.set(true);
    try {
      const { blob, name } = await this.api.exportVisit(this.visit()!.id);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      this.toast.show(`${name} downloaded.`);
    } catch (e) {
      this.toast.show(toApiError(e).message, 'error');
    } finally {
      this.exporting.set(false);
    }
  }

  protected setUnit(key: string, unit: string): void {
    const group = key === 'serum_creatinine' ? ['serum_creatinine'] : ['fasting_glucose', 'ogtt_glucose'];
    this.unitOverride.update((m) => ({ ...m, ...Object.fromEntries(group.map((k) => [k, unit])) }));
  }
  protected unitFor(key: string): string {
    const o = this.unitOverride()[key];
    if (o) return o;
    return key === 'serum_creatinine' ? this.prefs().creatinineUnit : this.prefs().glucoseUnit;
  }

  protected goToField(key: string): void {
    const el = document.getElementById('f-' + key);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.add('flash');
    setTimeout(() => el.classList.remove('flash'), 1400);
    setTimeout(() => (document.getElementById('in-' + key) as HTMLElement | null)?.focus({ preventScroll: true }), 350);
  }
  protected jump(section: string): void {
    document.getElementById('sec-' + section)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // ---------- screenings

  async run(diseases: Disease[]): Promise<void> {
    const v = this.visit();
    if (!v || !diseases.length) return;
    this.running.set(new Set([...this.running(), ...diseases]));
    try {
      if (!(await this.save(true))) throw new Error('save');
      // One request per disease: a model that refuses this patient (an age it was never trained on, say)
      // must not stop the others.
      const settled = await Promise.allSettled(diseases.map((d) => this.api.runScreenings(v.id, [d])));
      const done = diseases.filter((_, i) => settled[i].status === 'fulfilled');
      const fresh = settled.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
      this.results.update((rs) => [...rs.filter((s) => !done.includes(s.disease)), ...fresh]);
      settled.forEach((r, i) => {
        if (r.status === 'rejected') this.toast.show(`${DISEASE_LABEL[diseases[i]]}: ${toApiError(r.reason).message}`, 'error');
      });
      if (done.length) {
        this.toast.show(done.length === 1 ? `${DISEASE_LABEL[done[0]]} screening done.` : `${done.length} screenings done.`);
        const first = done[0];
        setTimeout(() => document.getElementById('card-' + first)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 60);
      }
    } catch (e) {
      this.toast.show(e instanceof Error && e.message === 'save' ? 'Could not save the values. Try again.' : toApiError(e).message, 'error');
    } finally {
      const r = new Set(this.running());
      diseases.forEach((d) => r.delete(d));
      this.running.set(r);
    }
  }
  protected runAllReady(): void {
    const ready = this.readiness().filter((r) => r.state === 'ready').map((r) => r.disease);
    void this.run(ready);
  }

  protected onAct(d: Disease, a: CardAction): void {
    this.action.set({ mode: a, screening: this.resultFor().get(d) ?? null, disease: d });
  }
  protected orderMissing(d: Disease): void {
    const r = this.readiness().find((x) => x.disease === d)!;
    this.action.set({ mode: 'order', screening: null, missing: r.missing, disease: d });
  }
  protected async actionDone(): Promise<void> {
    this.action.set(null);
    const v = this.visit()!;
    const [results, refs] = await Promise.all([this.api.visitScreenings(v.id), this.api.referrals({ patientId: v.patientId, size: 100 })]);
    this.results.set(results);
    this.referrals.set(refs.items);
  }

  // ---------- close and print

  protected async openClose(): Promise<void> {
    if (!(await this.save(true))) return;
    this.closing.set(true);
  }
  protected async confirmClose(): Promise<void> {
    this.closeBusy.set(true);
    try {
      const v = await this.api.closeVisit(this.visit()!.id);
      this.visit.set(v);
      this.closing.set(false);
      this.toast.show('Visit closed. It is now read-only.');
    } catch (e) {
      this.toast.show(toApiError(e).message, 'error');
    } finally {
      this.closeBusy.set(false);
    }
  }

  protected printSummary(): void {
    const v = this.visit()!;
    const p = this.patient()!;
    const prefs = this.prefs();
    const rows = (Object.keys(SECTION_LABELS) as FieldSection[])
      .map((s) => {
        const fs = FIELDS.filter((f) => f.section === s && v.values[f.key]);
        if (!fs.length) return '';
        return `<tr><th colspan="3">${esc(SECTION_LABELS[s])}</th></tr>` +
          fs.map((f) => `<tr><td>${esc(f.label)}</td><td><strong>${esc(formatValue(f.key, this.values()[f.key]?.value, prefs))}</strong></td><td>${new Date(this.values()[f.key]!.measuredAt).toLocaleDateString('en-GB')}</td></tr>`).join('');
      })
      .join('');
    const results = [...this.resultFor().values()]
      .map((s) => `<tr><td><strong>${esc(DISEASE_LABEL[s.disease])}</strong></td><td>${resultCell(s)}</td>
        <td>${s.reasons.slice(0, 3).map((x, i) => esc(reasonText(s, x, i === 0))).join('<br />')}</td>
        <td>${s.action ? esc(ACTION_LABEL[s.action]) : 'No action'}</td></tr>`)
      .join('');
    this.printer.print(
      `Visit summary · ${p.firstName} ${p.lastName}`,
      `<h1>Visit summary</h1>
       <p class="meta">${esc(p.firstName)} ${esc(p.lastName)} · born ${esc(p.dateOfBirth)} · file ${esc(p.fileNumber)} · visit of ${new Date(v.startedAt).toLocaleString('en-GB')}${v.closedAt ? ' · closed ' + new Date(v.closedAt).toLocaleString('en-GB') : ''}</p>
       <h2>Screening results</h2>
       ${results ? `<table><thead><tr><th>Disease</th><th>Level</th><th>Main reasons</th><th>Action</th></tr></thead><tbody>${results}</tbody></table>` : '<p>No screening was run.</p>'}
       <h2>Values</h2><table><thead><tr><th>Value</th><th>Result</th><th>Measured</th></tr></thead><tbody>${rows}</tbody></table>
       ${this.printer.signatureHtml()}`,
    );
  }

  protected resultText(s: Screening): string {
    return resultSummary(s);
  }

  protected backToFile(): void {
    void this.router.navigate(['/patients', this.visit()!.patientId]);
  }
}

function resultCell(s: Screening): string {
  if (s.level) return `<span class="pill ${s.level}">${esc(RISK_LABELS[s.level])}</span> ${s.kind === 'guideline' ? 'guideline check' : Math.round((s.probability ?? 0) * 100) + '%'}`;
  return esc(resultSummary(s));
}
