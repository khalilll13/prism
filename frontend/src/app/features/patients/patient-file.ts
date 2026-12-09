import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { toApiError } from '../../core/api/api';
import { Api, PatientRow, ReferralRow } from '../../core/api/api.service';
import { FollowUp, Note, Screening, Visit, VisitValues, DocumentEvent } from '../../core/api/models';
import { ConfirmService } from '../../core/ui/confirm.service';
import { ToastService } from '../../core/ui/toast.service';
import { ButtonDirective } from '../../shared/components/button';
import { Icon } from '../../shared/components/icon';
import { Pill } from '../../shared/components/pill';
import { ErrorState, Skeleton } from '../../shared/components/states';
import { TabDef, Tabs } from '../../shared/components/tabs';
import { HistoryTab } from './file/history-tab';
import { NotesTab } from './file/notes-tab';
import { OverviewTab } from './file/overview-tab';
import { VisitsTab } from './file/visits-tab';

export interface PatientFileData {
  patient: PatientRow;
  visits: Visit[];
  screenings: Screening[];
  followUps: FollowUp[];
  notes: Note[];
  referrals: ReferralRow[];
  latest: VisitValues;
  documents: DocumentEvent[];
}

@Component({
  selector: 'app-patient-file',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, ButtonDirective, Icon, Pill, ErrorState, Skeleton, Tabs, OverviewTab, VisitsTab, HistoryTab, NotesTab],
  template: `
    <div class="page">
      <a class="back-link" routerLink="/patients"><app-icon name="arrow-left" [size]="16" /> All patients</a>

      @if (error()) {
        <app-error title="We couldn’t open this patient file." [message]="error()!" (retry)="load()" />
      } @else if (!data()) {
        <app-skeleton [rows]="1" [height]="120" /><br /><app-skeleton [rows]="3" [height]="140" />
      } @else {
        @let d = data()!;
        @let p = d.patient;
        <header class="head">
          <span class="av" aria-hidden="true">{{ p.firstName[0] }}{{ p.lastName[0] }}</span>
          <div class="who">
            <h1>{{ p.firstName }} {{ p.lastName }}</h1>
            <p class="meta">
              {{ p.fileNumber }} · {{ p.age }} years · {{ p.sex === 'female' ? 'Female' : 'Male' }}{{ p.phone ? ' · ' + p.phone : '' }}
            </p>
            <div class="row-gap tags">
              @if (p.allergies && p.allergies !== 'None known') { <app-pill tone="warm"><app-icon name="alert" [size]="13" /> Allergy: {{ p.allergies }}</app-pill> }
              @if (openFollowUps() > 0) { <app-pill tone="line">{{ openFollowUps() }} open follow-up{{ openFollowUps() > 1 ? 's' : '' }}</app-pill> }
            </div>
          </div>
          <div class="acts">
            <button appButton variant="ghost" type="button" (click)="remove()">Delete</button>
            <a appButton variant="secondary" [routerLink]="['/patients', p.id, 'edit']">Edit</a>
            <button appButton variant="coral" type="button" (click)="startVisit()" [disabled]="starting()">
              @if (openVisit()) { Continue today’s visit } @else { Start a visit }
              <app-icon name="arrow-right" [size]="18" [stroke]="2.4" />
            </button>
          </div>
        </header>

        <app-tabs [tabs]="tabs()" [(active)]="tab" label="Patient file" />

        <section class="panel" role="tabpanel" [id]="'panel-' + tab()" [attr.aria-labelledby]="'tab-' + tab()">
          @switch (tab()) {
            @case ('overview') { <app-overview-tab [data]="d" (changed)="load()" (openTab)="tab.set($event)" /> }
            @case ('visits') { <app-visits-tab [data]="d" (start)="startVisit()" /> }
            @case ('history') { <app-history-tab [data]="d" /> }
            @case ('notes') { <app-notes-tab [data]="d" (changed)="load()" /> }
          }
        </section>
      }
    </div>
  `,
  styles: `
    .head { display: flex; align-items: center; gap: 20px; margin-bottom: 22px; flex-wrap: wrap; }
    .av { display: grid; place-items: center; width: 76px; height: 76px; border-radius: 50%; background: var(--card-tint); color: var(--primary); font-weight: 800; font-size: 24px; }
    .who { flex: 1; min-width: 260px; }
    .meta { color: var(--muted); margin-top: 2px; }
    .tags { margin-top: 8px; }
    .acts { display: flex; gap: 8px; flex-wrap: wrap; }
    .panel { margin-top: 20px; outline: none; }
  `,
})
export class PatientFile {
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  readonly id = input.required<string>();
  protected readonly tab = signal(inject(ActivatedRoute).snapshot.queryParamMap.get('tab') ?? 'overview');
  protected readonly data = signal<PatientFileData | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly starting = signal(false);

  protected readonly openVisit = computed(() => this.data()?.visits.find((v) => v.status === 'open') ?? null);
  protected readonly openFollowUps = computed(() => this.data()?.followUps.filter((f) => !f.done).length ?? 0);
  protected readonly tabs = computed<TabDef[]>(() => {
    const d = this.data();
    return [
      { id: 'overview', label: 'Overview' },
      { id: 'visits', label: 'Visits', count: d?.visits.length },
      { id: 'history', label: 'Screening history', count: d?.screenings.length },
      { id: 'notes', label: 'Referrals and notes', count: d ? d.referrals.length + d.notes.length : null },
    ];
  });

  constructor() {
    effect(() => {
      this.id();
      untracked(() => void this.load());
    });
    effect(() => {
      const t = this.tab();
      untracked(() => this.router.navigate([], { queryParams: { tab: t === 'overview' ? null : t }, replaceUrl: true, queryParamsHandling: 'merge' }));
    });
  }

  async load(): Promise<void> {
    this.error.set(null);
    const id = this.id();
    try {
      const [patient, visits, screenings, followUps, notes, referrals, latest, documents] = await Promise.all([
        this.api.patient(id), this.api.visits(id), this.api.patientScreenings(id), this.api.patientFollowUps(id),
        this.api.notes(id), this.api.referrals({ patientId: id, size: 100 }), this.api.latestValues(id),
        this.api.patientDocuments(id),
      ]);
      this.data.set({ patient, visits, screenings, followUps, notes, referrals: referrals.items, latest, documents });
    } catch (e) {
      this.error.set(toApiError(e).message);
    }
  }

  protected async startVisit(): Promise<void> {
    const open = this.openVisit();
    if (open) {
      await this.router.navigate(['/visits', open.id]);
      return;
    }
    this.starting.set(true);
    try {
      const v = await this.api.startVisit(this.id());
      await this.router.navigate(['/visits', v.id]);
    } catch (e) {
      this.toast.show(toApiError(e).message, 'error');
    } finally {
      this.starting.set(false);
    }
  }

  protected async remove(): Promise<void> {
    const p = this.data()?.patient;
    if (!p) return;
    const ok = await this.confirm.ask({
      title: `Delete ${p.firstName} ${p.lastName}?`,
      message: 'The patient file is removed from your list. Visits, results and referrals are kept in the records and an administrator can restore them.',
      confirmLabel: 'Delete patient',
      tone: 'danger',
      art: 'dataset-stack',
    });
    if (!ok) return;
    try {
      await this.api.deletePatient(p.id);
      this.toast.show('Patient deleted.');
      await this.router.navigateByUrl('/patients');
    } catch (e) {
      this.toast.show(toApiError(e).message, 'error');
    }
  }
}
