import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { Api } from '../../../core/api/api.service';
import { FollowUp, Screening } from '../../../core/api/models';
import { AuthService } from '../../../core/auth/auth.service';
import { ACTION_LABEL } from '../../../core/clinical/actions';
import { bmi } from '../../../core/clinical/derived';
import { fieldLabel } from '../../../core/clinical/fields';
import { displaySpec, toDisplay } from '../../../core/clinical/units';
import { DISEASES } from '../../../core/config';
import { DISEASE_ILLUSTRATION, DISEASE_LABEL } from '../../../core/ui/illustrations';
import { ToastService } from '../../../core/ui/toast.service';
import { Card } from '../../../shared/components/card';
import { IconDisc } from '../../../shared/components/icon-disc';
import { Pill } from '../../../shared/components/pill';
import { ResultBadge } from '../../../shared/components/result-badge';
import { EmptyState } from '../../../shared/components/states';
import { AppDatePipe } from '../../../shared/pipes/app-date.pipe';
import { FIELD_BY_KEY, NumberField } from '../../../core/clinical/fields';
import type { PatientFileData } from '../patient-file';

const KEY_VALUES = ['fasting_glucose', 'ogtt_glucose', 'serum_creatinine', 'haemoglobin', 'cholesterol', 'alt', 'total_bilirubin'];

@Component({
  selector: 'app-overview-tab',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Card, IconDisc, Pill, ResultBadge, EmptyState, AppDatePipe],
  template: `
    @let d = data();
    <div class="grid">
      <div class="stack">
        <app-card>
          <div class="card-title"><h2>Latest values</h2><app-icon-disc name="pulse-strip" [size]="44" /></div>
          @if (values().length === 0) {
            <app-empty [compact]="true" art="specimen-tube" title="No values recorded yet" message="Values appear here after the first visit." />
          } @else {
            <div class="vals">
              @for (v of values(); track v.label) {
                <div class="val">
                  <p class="vl">{{ v.label }}</p>
                  <p class="value-big">{{ v.value }}<small>{{ v.unit }}</small></p>
                  <p class="vd">{{ v.date | appDate }}</p>
                </div>
              }
            </div>
          }
        </app-card>

        <app-card>
          <div class="card-title"><h2>Identity and background</h2></div>
          <dl class="dl">
            <dt>Date of birth</dt><dd>{{ d.patient.dateOfBirth | appDate }} ({{ d.patient.age }} years)</dd>
            <dt>Phone</dt><dd>{{ d.patient.phone || '—' }}</dd>
            <dt>Email</dt><dd>{{ d.patient.email || '—' }}</dd>
            <dt>Address</dt><dd>{{ d.patient.address || '—' }}</dd>
            <dt>Allergies</dt><dd>{{ d.patient.allergies || 'None recorded' }}</dd>
            <dt>Family history</dt><dd>{{ d.patient.familyHistory || 'None recorded' }}</dd>
            @if (d.patient.notes) { <dt>Notes</dt><dd class="pre">{{ d.patient.notes }}</dd> }
          </dl>
        </app-card>
      </div>

      <div class="stack">
        <app-card>
          <div class="card-title"><h2>Latest result per disease</h2>
            <button class="link-btn" type="button" (click)="openTab.emit('history')">See history</button></div>
          <ul class="res">
            @for (r of latestResults(); track r.disease) {
              <li>
                <app-icon-disc [name]="r.art" [size]="46" />
                <div class="grow">
                  <p class="dn">{{ r.label }}</p>
                  <p class="dm">
                    @if (r.s) { {{ r.s.createdAt | appDate }}{{ r.s.action ? ' · ' + actionLabel[r.s.action] : ' · No action yet' }} }
                    @else { Not screened yet }
                  </p>
                </div>
                @if (r.s) { <app-result-badge [s]="r.s" /> }
              </li>
            }
          </ul>
        </app-card>

        <app-card>
          <div class="card-title"><h2>Open follow-ups</h2><app-icon-disc name="clipboard" [size]="44" /></div>
          @if (open().length === 0) {
            <p class="muted small">Nothing to follow up. Tests ordered from a visit appear here.</p>
          } @else {
            <ul class="fu">
              @for (f of open(); track f.id) {
                <li>
                  <label class="chk">
                    <input type="checkbox" (change)="done(f)" />
                    <span>
                      <strong>{{ f.label }}</strong>
                      <span class="small muted"> · {{ f.type === 'test' ? 'Test' : 'Recall' }}{{ f.dueDate ? ', due ' + (f.dueDate | appDate) : '' }}</span>
                    </span>
                  </label>
                  @if (f.dueDate && f.dueDate < today) { <app-pill tone="warm">Overdue</app-pill> }
                </li>
              }
            </ul>
          }
        </app-card>
      </div>
    </div>
  `,
  styles: `
    .grid { display: grid; grid-template-columns: 1.1fr 1fr; gap: 20px; align-items: start; }
    .vals { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 12px; }
    .val { padding: 14px; border-radius: 16px; background: var(--surface); }
    .vl { font-size: 12.5px; font-weight: 700; color: var(--muted); margin-bottom: 4px; }
    .vd { font-size: 12px; color: var(--accent); margin-top: 4px; font-weight: 700; }
    .pre { white-space: pre-wrap; font-weight: 400; }
    .res, .fu { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 10px; }
    .res li { display: flex; align-items: center; gap: 12px; }
    .grow { flex: 1; min-width: 0; }
    .dn { font-weight: 800; color: var(--primary); }
    .dm { font-size: 13px; color: var(--muted); }
    .fu li { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 12px; border-radius: 14px; background: var(--surface); }
    .chk { display: flex; gap: 10px; align-items: flex-start; cursor: pointer; }
    .chk input { margin-top: 4px; accent-color: var(--primary); width: 17px; height: 17px; }
    .link-btn { border: 0; background: none; color: var(--accent); font: inherit; font-weight: 700; cursor: pointer; text-decoration: underline; text-underline-offset: 3px; }
    @media (max-width: 960px) { .grid { grid-template-columns: 1fr; } }
  `,
})
export class OverviewTab {
  private readonly api = inject(Api);
  private readonly toast = inject(ToastService);
  private readonly auth = inject(AuthService);
  readonly data = input.required<PatientFileData>();
  readonly changed = output<void>();
  readonly openTab = output<string>();
  protected readonly actionLabel = ACTION_LABEL;
  protected readonly today = new Date().toISOString().slice(0, 10);

  protected readonly values = computed(() => {
    const L = this.data().latest;
    const prefs = this.auth.user()!.preferences;
    const out: { label: string; value: string; unit: string; date: string }[] = [];
    if (L['systolic_bp'] && L['diastolic_bp']) {
      out.push({ label: 'Blood pressure', value: `${L['systolic_bp'].value}/${L['diastolic_bp'].value}`, unit: 'mmHg', date: L['systolic_bp'].measuredAt });
    }
    if (L['weight'] && L['height']) {
      out.push({ label: 'BMI', value: String(bmi(+L['weight'].value, +L['height'].value)), unit: 'kg/m²', date: L['weight'].measuredAt });
    }
    for (const k of KEY_VALUES) {
      const mv = L[k];
      if (!mv) continue;
      const f = FIELD_BY_KEY[k] as NumberField;
      out.push({ label: cap(fieldLabel(k)), value: String(toDisplay(k, +mv.value, prefs)), unit: displaySpec(f, prefs).unit, date: mv.measuredAt });
    }
    return out;
  });

  protected readonly latestResults = computed(() =>
    DISEASES.map((disease) => {
      const s = this.data().screenings.filter((x) => x.disease === disease).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] as Screening | undefined;
      return { disease, label: DISEASE_LABEL[disease], art: DISEASE_ILLUSTRATION[disease], s };
    }),
  );
  protected readonly open = computed(() => this.data().followUps.filter((f) => !f.done));

  protected async done(f: FollowUp): Promise<void> {
    try {
      await this.api.updateFollowUp(f.id, { done: true });
      this.toast.show(`Marked done: ${f.label}.`);
      this.changed.emit();
    } catch {
      this.toast.show('Could not update the follow-up. Try again.', 'error');
    }
  }
}

function cap(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
