import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { toApiError } from '../../core/api/api';
import { Api, PatientQuery, PatientRow } from '../../core/api/api.service';
import { Extraction, Page } from '../../core/api/models';
import { ToastService } from '../../core/ui/toast.service';
import { ImportReview, ReviewedImport } from '../documents/import-review';
import { ButtonDirective } from '../../shared/components/button';
import { Icon } from '../../shared/components/icon';
import { Pagination } from '../../shared/components/pagination';
import { RiskBadge } from '../../shared/components/risk-badge';
import { EmptyState, ErrorState, PageHeader, Skeleton } from '../../shared/components/states';
import { relativeDays } from '../../shared/pipes/app-date.pipe';

@Component({
  selector: 'app-patient-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, ButtonDirective, Icon, Pagination, RiskBadge, EmptyState, ErrorState, PageHeader, Skeleton, ImportReview],
  template: `
    <div class="page">
      <app-page-header label="Patients" title="Your patients" [subtitle]="subtitle()">
        <input #docInput type="file" class="sr-only" accept="application/pdf,image/jpeg,image/png,image/webp,image/tiff"
               (change)="onFile($event)" aria-label="Choose a document to import" />
        <button appButton variant="secondary" type="button" [disabled]="importing()" (click)="docInput.click()"
                title="Create a patient from a Prism PDF, a lab report PDF or a photo of a lab report">
          {{ importing() ? 'Reading…' : 'Import document' }}</button>
        <a appButton routerLink="/patients/new"><app-icon name="plus" [size]="18" [stroke]="2.4" /> New patient</a>
      </app-page-header>
      <app-import-review [extraction]="extraction()" mode="new" (confirmed)="onReviewed($event)" (cancel)="extraction.set(null)" />

      <form class="toolbar" role="search" (submit)="$event.preventDefault()">
        <div class="field grow">
          <label for="q">Search</label>
          <div class="input-wrap">
            <input id="q" class="input" type="search" placeholder="Name or file number" [value]="q()"
                   (input)="onSearch($any($event.target).value)" autocomplete="off" />
            <span class="input-action" aria-hidden="true"><app-icon name="search" [size]="18" /></span>
          </div>
        </div>
        <div class="field">
          <label for="sex">Sex</label>
          <select id="sex" class="input" [value]="sex()" (change)="set(sex, $any($event.target).value)">
            <option value="">All</option><option value="female">Female</option><option value="male">Male</option>
          </select>
        </div>
        <div class="field age">
          <span class="field-label" id="age-l">Age</span>
          <div class="row-gap" role="group" aria-labelledby="age-l">
            <input class="input" type="number" min="0" max="120" placeholder="From" aria-label="Minimum age" [value]="ageMin() ?? ''"
                   (change)="set(ageMin, num($any($event.target).value))" />
            <input class="input" type="number" min="0" max="120" placeholder="To" aria-label="Maximum age" [value]="ageMax() ?? ''"
                   (change)="set(ageMax, num($any($event.target).value))" />
          </div>
        </div>
        <label class="chip-toggle">
          <input type="checkbox" [checked]="highRisk()" (change)="set(highRisk, $any($event.target).checked)" />
          Has a high-risk result
        </label>
        <div class="field">
          <label for="sort">Sort by</label>
          <select id="sort" class="input" [value]="sort()" (change)="set(sort, $any($event.target).value)">
            <option value="name">Name</option><option value="lastVisit">Last visit</option>
          </select>
        </div>
      </form>

      @if (error()) {
        <app-error title="We couldn’t load your patients." [message]="error()!" (retry)="load()" />
      } @else if (loading() && !data()) {
        <app-skeleton [rows]="6" [height]="66" />
      } @else if (data(); as d) {
        @if (d.items.length === 0) {
          @if (hasFilters()) {
            <app-empty art="filter" title="No patient matches these filters" message="Try another name or clear the filters.">
              <button appButton variant="secondary" type="button" (click)="clear()">Clear filters</button>
            </app-empty>
          } @else {
            <app-empty art="dataset-stack" title="No patients yet" message="Add your first patient to start a visit and run screenings.">
              <a appButton routerLink="/patients/new">New patient</a>
            </app-empty>
          }
        } @else {
          <ul class="list" [class.dim]="loading()" aria-label="Patients">
            @for (p of d.items; track p.id) {
              <li>
                <a class="list-row" [routerLink]="['/patients', p.id]">
                  <span class="avatar-sm" aria-hidden="true">{{ p.firstName[0] }}{{ p.lastName[0] }}</span>
                  <span class="grow">
                    <span class="name">{{ p.lastName }}, {{ p.firstName }}</span>
                    <span class="meta"> · {{ p.fileNumber }}</span><br />
                    <span class="meta">{{ p.age }} years · {{ p.sex === 'female' ? 'Female' : 'Male' }}
                      · {{ p.lastVisitAt ? 'Last visit ' + rel(p.lastVisitAt) : 'No visit yet' }}</span>
                  </span>
                  @if (p.hasHighRisk) { <app-risk-badge level="high" suffix=" risk result" /> }
                  <app-icon class="chev" name="arrow-right" [size]="18" />
                </a>
              </li>
            }
          </ul>
          <app-pagination [page]="d.page" [size]="d.size" [total]="d.total" (pageChange)="page.set($event)" />
        }
      }
    </div>
  `,
  styles: `
    .age .input { width: 92px; }
    .dim { opacity: .55; transition: opacity .2s; }
  `,
})
export class PatientList {
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  protected readonly importing = signal(false);
  protected readonly extraction = signal<Extraction | null>(null);
  protected readonly q = signal(inject(ActivatedRoute).snapshot.queryParamMap.get('q') ?? '');
  protected readonly sex = signal('');
  protected readonly ageMin = signal<number | null>(null);
  protected readonly ageMax = signal<number | null>(null);
  protected readonly highRisk = signal(false);
  protected readonly sort = signal<'name' | 'lastVisit'>('name');
  protected readonly page = signal(0);
  protected readonly data = signal<Page<PatientRow> | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  private searchTimer: ReturnType<typeof setTimeout> | null = null;
  private seq = 0;

  protected readonly query = computed<PatientQuery>(() => ({
    q: this.q(), sex: this.sex(), ageMin: this.ageMin(), ageMax: this.ageMax(), highRisk: this.highRisk(),
    sort: this.sort(), page: this.page(), size: 10,
  }));
  protected readonly hasFilters = computed(() => !!(this.q() || this.sex() || this.ageMin() !== null || this.ageMax() !== null || this.highRisk()));
  protected readonly subtitle = computed(() => {
    const d = this.data();
    return d ? `${d.total} ${d.total === 1 ? 'patient' : 'patients'}${this.hasFilters() ? ' match' : ''}` : null;
  });

  constructor() {
    effect(() => {
      this.query();
      untracked(() => void this.load());
    });
  }

  /** Reads a document; the review screen opens with the patient and the values found. */
  protected async onFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    this.importing.set(true);
    try {
      this.extraction.set(await this.api.importForNewPatient(file));
    } catch (e) {
      this.toast.show(toApiError(e).message, 'error');
    } finally {
      this.importing.set(false);
    }
  }

  /** After review: create the patient (or use the existing one), start a visit with the values, open it. */
  protected async onReviewed(r: ReviewedImport): Promise<void> {
    this.extraction.set(null);
    this.importing.set(true);
    try {
      const patientId = r.existingPatientId ?? (await this.api.createPatient(r.patient!)).id;
      const visit = await this.api.startVisit(patientId);
      await this.api.saveVisit(visit.id, { ...visit.values, ...r.values }, r.info);
      this.toast.show(`${r.info.accepted} values added from ${r.info.documentName}.`);
      await this.router.navigate(['/visits', visit.id]);
    } catch (e) {
      this.toast.show(toApiError(e).message, 'error');
    } finally {
      this.importing.set(false);
    }
  }

  protected set<T>(s: { set(v: T): void }, v: T): void {
    s.set(v);
    this.page.set(0);
  }
  protected num(v: string): number | null {
    return v === '' ? null : Math.max(0, Math.min(120, Number(v)));
  }
  protected onSearch(v: string): void {
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.set(this.q, v.trim()), 250);
  }
  protected clear(): void {
    this.q.set('');
    this.sex.set('');
    this.ageMin.set(null);
    this.ageMax.set(null);
    this.highRisk.set(false);
    this.page.set(0);
  }
  protected rel(iso: string): string {
    return relativeDays(iso);
  }

  async load(): Promise<void> {
    const id = ++this.seq;
    this.loading.set(true);
    this.error.set(null);
    try {
      const res = await this.api.patients(this.query());
      if (id === this.seq) this.data.set(res);
    } catch (e) {
      if (id === this.seq) this.error.set(toApiError(e).message);
    } finally {
      if (id === this.seq) this.loading.set(false);
    }
  }
}
