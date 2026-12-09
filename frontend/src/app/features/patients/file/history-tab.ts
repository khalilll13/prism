import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Screening, Visit } from '../../../core/api/models';
import { AuthService } from '../../../core/auth/auth.service';
import { ACTION_LABEL } from '../../../core/clinical/actions';
import { FIELDS, SECTION_LABELS, FieldSection } from '../../../core/clinical/fields';
import { formatValue } from '../../../core/clinical/units';
import { DISEASES } from '../../../core/config';
import { DISEASE_ILLUSTRATION, DISEASE_LABEL } from '../../../core/ui/illustrations';
import { Card } from '../../../shared/components/card';
import { Icon } from '../../../shared/components/icon';
import { IconDisc } from '../../../shared/components/icon-disc';
import { Pill } from '../../../shared/components/pill';
import { ResultBadge } from '../../../shared/components/result-badge';
import { RiskTrend } from '../../../shared/components/risk-trend';
import { EmptyState } from '../../../shared/components/states';
import { AppDatePipe } from '../../../shared/pipes/app-date.pipe';
import type { PatientFileData } from '../patient-file';

@Component({
  selector: 'app-history-tab',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Card, Icon, IconDisc, Pill, ResultBadge, RiskTrend, EmptyState, AppDatePipe],
  template: `
    @if (data().screenings.length === 0) {
      <app-empty art="microscope" title="No screening history yet" message="Results appear here once screenings are run during a visit." />
    } @else {
      <h2 class="h">Trend per disease</h2>
      <div class="trends">
        @for (t of trends(); track t.disease) {
          <app-card padding="sm" class="trend">
            <div class="th">
              <app-icon-disc [name]="t.art" [size]="40" />
              <h3>{{ t.label }}</h3>
              <span class="sp"></span>
              <app-result-badge [s]="t.latest" />
            </div>
            <app-risk-trend [points]="t.points" [name]="t.label + ' estimated risk'" />
          </app-card>
        }
      </div>

      <div class="cols">
        <section>
          <h2 class="h">Timeline</h2>
          <ol class="tl">
            @for (g of timeline(); track g.visit.id) {
              <li class="tg">
                <span class="dot" aria-hidden="true"></span>
                <div class="tgh">
                  <a [routerLink]="['/visits', g.visit.id]" class="tdate">{{ g.visit.startedAt | appDate }}</a>
                  <span class="muted small">{{ g.items.length }} screening{{ g.items.length > 1 ? 's' : '' }}</span>
                </div>
                <ul class="ti">
                  @for (s of g.items; track s.id) {
                    <li>
                      <span class="tn">{{ label[s.disease] }}</span>
                      <app-result-badge [s]="s" />
                      @if (s.action) { <app-pill [tone]="s.action === 'dismissed' ? 'outline' : 'line'">{{ action[s.action] }}</app-pill> }
                      @else if ((s.level && s.level !== 'low') || s.suggestRefer) { <app-pill tone="warm">No action</app-pill> }
                    </li>
                  }
                </ul>
              </li>
            }
          </ol>

          <h2 class="h docs-h">Documents</h2>
          @if (!data().documents.length) {
            <p class="muted small">No document imported or exported yet.</p>
          } @else {
            <ul class="docs" role="list">
              @for (d of data().documents; track d.id) {
                <li>
                  <app-icon [name]="d.kind === 'import' ? 'upload' : 'download'" [size]="18" />
                  <div>
                    <p class="dn"><strong>{{ d.kind === 'import' ? 'Imported' : 'Exported' }}</strong> {{ d.documentName }}</p>
                    <p class="muted small">{{ d.userName }} · {{ d.createdAt | appDate: 'datetime' }}@if (d.detail) { · {{ d.detail }} }</p>
                  </div>
                </li>
              }
            </ul>
          }
        </section>

        <section>
          <div class="ch">
            <h2 class="h">Compare two visits</h2>
            <app-icon-disc name="scales" [size]="48" />
          </div>
          @if (closedVisits().length < 2) {
            <p class="muted small">Two visits are needed to compare.</p>
          } @else {
            <div class="pick">
              <div class="field">
                <label for="va">Earlier visit</label>
                <select id="va" class="input" (change)="a.set($any($event.target).value)">
                  @for (v of closedVisits(); track v.id) { <option [value]="v.id" [selected]="v.id === a()">{{ v.startedAt | appDate }}</option> }
                </select>
              </div>
              <app-icon name="arrow-right" [size]="20" class="arr" />
              <div class="field">
                <label for="vb">Later visit</label>
                <select id="vb" class="input" (change)="b.set($any($event.target).value)">
                  @for (v of closedVisits(); track v.id) { <option [value]="v.id" [selected]="v.id === b()">{{ v.startedAt | appDate }}</option> }
                </select>
              </div>
            </div>

            @if (comparison(); as c) {
              <app-card padding="sm" class="cmp">
                <h3 class="sub">Results</h3>
                <table class="table">
                  <thead><tr><th scope="col">Disease</th><th scope="col">{{ c.va.startedAt | appDate }}</th><th scope="col">{{ c.vb.startedAt | appDate }}</th></tr></thead>
                  <tbody>
                    @for (r of c.results; track r.disease) {
                      <tr>
                        <th scope="row" class="rn">{{ label[r.disease] }}</th>
                        <td>@if (r.a) { <app-result-badge [s]="r.a" /> } @else { <span class="muted">—</span> }</td>
                        <td>@if (r.b) { <app-result-badge [s]="r.b" /> } @else { <span class="muted">—</span> }</td>
                      </tr>
                    }
                  </tbody>
                </table>
                <div class="vh">
                  <h3 class="sub">Values <span class="muted small">· {{ c.changedCount }} changed</span></h3>
                  <label class="chip-toggle sm"><input type="checkbox" [checked]="onlyChanged()" (change)="onlyChanged.set($any($event.target).checked)" /> Only changed values</label>
                </div>
                <table class="table vals">
                  <tbody>
                    @for (sec of c.sections; track sec.section) {
                      <tr class="sec"><th colspan="3" scope="colgroup">{{ sec.label }}</th></tr>
                      @for (r of sec.rows; track r.key) {
                        @if (!onlyChanged() || r.changed) {
                        <tr [class.changed]="r.changed">
                          <th scope="row" class="rn">{{ r.label }}</th>
                          <td>{{ r.a }}</td>
                          <td>
                            {{ r.b }}
                            @if (r.changed) {
                              <span class="chg">
                                @if (r.dir === 'up') { <app-icon name="arrow-up" [size]="13" [stroke]="2.6" /> }
                                @else if (r.dir === 'down') { <app-icon name="arrow-down" [size]="13" [stroke]="2.6" /> }
                                changed
                              </span>
                            }
                          </td>
                        </tr>
                        }
                      }
                    }
                  </tbody>
                </table>
              </app-card>
            }
          }
        </section>
      </div>
    }
  `,
  styles: `
    .docs-h { margin-top: var(--space-6); }
    .docs { list-style: none; padding: 0; margin: 0; display: grid; gap: var(--space-3); }
    .docs li { display: flex; gap: var(--space-3); align-items: flex-start; }
    .docs p { margin: 0; }
    .dn { word-break: break-all; }
    .h { font-size: 18px; margin: 4px 0 14px; }
    .trends { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 14px; margin-bottom: 28px; }
    .th { display: flex; align-items: center; gap: 10px; margin-bottom: 8px; }
    .sp { flex: 1; }
    .cols { display: grid; grid-template-columns: 1fr 1.25fr; gap: 28px; align-items: start; }
    .tl { list-style: none; margin: 0; padding: 0 0 0 22px; border-left: 2px solid var(--line); }
    .tg { position: relative; padding: 0 0 20px 8px; }
    .dot { position: absolute; left: -32px; top: 3px; width: 16px; height: 16px; border-radius: 50%; background: var(--card); border: 3px solid var(--coral); }
    .tgh { display: flex; align-items: baseline; gap: 10px; margin-bottom: 8px; }
    .tdate { font-weight: 800; }
    .ti { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
    .ti li { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 8px 12px; background: var(--card); border-radius: 14px; }
    .tn { min-width: 72px; font-weight: 700; color: var(--primary); font-size: 14px; }
    .ch { display: flex; align-items: center; justify-content: space-between; }
    .pick { display: flex; align-items: flex-end; gap: 10px; margin-bottom: 14px; }
    .pick .field { flex: 1; }
    .arr { color: var(--accent); margin-bottom: 12px; }
    .sub { font-size: 15px; margin: 6px 14px 10px; }
    .rn { font-weight: 700; color: var(--ink); text-transform: none; letter-spacing: 0; font-size: 14px; }
    .vh { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-right: 10px; }
    .chip-toggle.sm { min-height: 34px; padding: 0 12px; font-size: 13px; }
    .vals tr.sec th { padding-top: 16px; color: var(--accent); }
    tr.changed td, tr.changed th { background: var(--warm); }
    tr.changed th { border-radius: 12px 0 0 12px; }
    tr.changed td:last-child { border-radius: 0 12px 12px 0; }
    .chg { display: inline-flex; align-items: center; gap: 3px; margin-left: 8px; font-size: 12px; font-weight: 800; color: var(--coral-text); }
    @media (max-width: 1000px) { .cols { grid-template-columns: 1fr; } }
  `,
})
export class HistoryTab {
  private readonly auth = inject(AuthService);
  readonly data = input.required<PatientFileData>();
  protected readonly label = DISEASE_LABEL;
  protected readonly action = ACTION_LABEL;

  protected readonly trends = computed(() =>
    DISEASES.map((disease) => {
      // Trends only for estimated risks: not the skin conditions, not the guideline checks (no probability)
      const ss = this.data().screenings
        .filter((s) => s.disease === disease && s.kind === 'model' && s.level !== null && s.probability !== null)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      return { disease, label: DISEASE_LABEL[disease], art: DISEASE_ILLUSTRATION[disease], latest: ss.at(-1)!,
               points: ss.map((s) => ({ date: s.createdAt, probability: s.probability!, level: s.level! })) };
    }).filter((t) => t.points.length > 0),
  );

  protected readonly timeline = computed(() => {
    const byVisit = new Map<string, Screening[]>();
    for (const s of this.data().screenings) byVisit.set(s.visitId, [...(byVisit.get(s.visitId) ?? []), s]);
    return this.data().visits
      .filter((v) => byVisit.has(v.id))
      .map((visit) => ({ visit, items: byVisit.get(visit.id)!.sort((a, b) => a.disease.localeCompare(b.disease)) }));
  });

  protected readonly closedVisits = computed(() => this.data().visits.filter((v) => v.status === 'closed' || this.timeline().some((t) => t.visit.id === v.id)));
  protected readonly onlyChanged = signal(false);
  protected readonly a = linkedSignal(() => this.closedVisits()[1]?.id ?? '');
  protected readonly b = linkedSignal(() => this.closedVisits()[0]?.id ?? '');

  protected readonly comparison = computed(() => {
    const va = this.data().visits.find((v) => v.id === this.a());
    const vb = this.data().visits.find((v) => v.id === this.b());
    if (!va || !vb) return null;
    const prefs = this.auth.user()!.preferences;
    const sOf = (v: Visit) => this.data().screenings.filter((s) => s.visitId === v.id);
    const results = DISEASES.map((disease) => ({
      disease, a: sOf(va).find((s) => s.disease === disease), b: sOf(vb).find((s) => s.disease === disease),
    })).filter((r) => r.a || r.b);
    let changedCount = 0;
    const sections = (Object.keys(SECTION_LABELS) as FieldSection[]).map((section) => {
      const rows = FIELDS.filter((f) => f.section === section)
        .map((f) => {
          const x = va.values[f.key];
          const y = vb.values[f.key];
          if (!x && !y) return null;
          const changed = !x || !y || String(x.value) !== String(y.value);
          if (changed) changedCount++;
          const dir = x && y && typeof x.value === 'number' && typeof y.value === 'number' ? (y.value > x.value ? 'up' : y.value < x.value ? 'down' : null) : null;
          return { key: f.key, label: f.label, a: formatValue(f.key, x?.value, prefs), b: formatValue(f.key, y?.value, prefs), changed, dir };
        })
        .filter((r): r is NonNullable<typeof r> => r !== null);
      return { section, label: SECTION_LABELS[section], rows };
    }).filter((s) => s.rows.length > 0 && (!this.onlyChanged() || s.rows.some((r) => r.changed)));
    return { va, vb, results, sections, changedCount };
  });
}
