import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { toApiError } from '../../core/api/api';
import { Api, ReferralRow } from '../../core/api/api.service';
import { Referral, Specialty } from '../../core/api/models';
import { SPECIALTIES, SPECIALTY_LABEL } from '../../core/clinical/actions';
import { ConfirmService } from '../../core/ui/confirm.service';
import { PrintService, esc } from '../../core/ui/print.service';
import { ToastService } from '../../core/ui/toast.service';
import { ButtonDirective } from '../../shared/components/button';
import { Card } from '../../shared/components/card';
import { Icon } from '../../shared/components/icon';
import { ReferralStatus } from '../../shared/components/referral-status';
import { ErrorState, Skeleton } from '../../shared/components/states';
import { AppDatePipe } from '../../shared/pipes/app-date.pipe';

@Component({
  selector: 'app-referral-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, ButtonDirective, Card, Icon, ReferralStatus, ErrorState, Skeleton, AppDatePipe],
  template: `
    <div class="page narrow">
      <a class="back-link" routerLink="/referrals"><app-icon name="arrow-left" [size]="16" /> All referrals</a>
      @if (error()) {
        <app-error title="We couldn’t open this referral." [message]="error()!" (retry)="load()" />
      } @else if (!ref()) {
        <app-skeleton [rows]="1" [height]="400" />
      } @else {
        @let r = ref()!;
        <header class="h">
          <div>
            <p class="lbl">Referral · {{ specialty[r.specialty] }}</p>
            <h1>{{ r.patientName }}</h1>
            <p class="muted"><a [routerLink]="['/patients', r.patientId]">{{ r.patientFileNumber }}</a> · written {{ r.createdAt | appDate: 'datetime' }}</p>
          </div>
          <app-referral-status [status]="r.status" />
        </header>

        <ol class="steps" aria-label="Status">
          <li [class.on]="true">Draft</li>
          <li [class.on]="r.status !== 'draft'">Sent{{ r.sentAt ? ' · ' + (r.sentAt | appDate) : '' }}</li>
          <li [class.on]="r.status === 'answered'">Answered{{ r.answeredAt ? ' · ' + (r.answeredAt | appDate) : '' }}</li>
        </ol>

        <app-card>
          @if (r.status === 'draft') {
            <div class="field">
              <label for="sp">Specialty</label>
              <select id="sp" class="input" [value]="spec()" (change)="spec.set($any($event.target).value); dirty.set(true)">
                @for (s of specialties; track s) { <option [value]="s">{{ specialty[s] }}</option> }
              </select>
            </div>
            <div class="field">
              <label for="lt">Letter</label>
              <textarea id="lt" class="input letter" [value]="text()" (input)="text.set($any($event.target).value); dirty.set(true)"></textarea>
            </div>
          } @else {
            <p class="small muted">Sent letters can’t be edited.</p>
            <div class="letter-view">{{ r.letterText }}</div>
          }
        </app-card>

        <div class="acts">
          <button appButton variant="secondary" type="button" (click)="print()">Print or save as PDF</button>
          @if (r.status === 'draft') {
            <button appButton variant="secondary" type="button" (click)="save()" [disabled]="!dirty() || busy()">Save draft</button>
            <button appButton type="button" (click)="setStatus('sent')" [disabled]="busy()">Mark as sent</button>
          } @else if (r.status === 'sent') {
            <button appButton type="button" (click)="setStatus('answered')" [disabled]="busy()">Mark as answered</button>
          }
        </div>
      }
    </div>
  `,
  styles: `
    .narrow { max-width: 900px; }
    .h { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; margin-bottom: 18px; }
    .lbl { display: inline-block; text-transform: uppercase; letter-spacing: .09em; font-size: 11.5px; font-weight: 800; color: var(--accent); background: var(--card-tint); padding: 4px 12px; border-radius: 999px; margin-bottom: 6px; }
    .steps { list-style: none; display: flex; gap: 8px; padding: 0; margin: 0 0 16px; flex-wrap: wrap; }
    .steps li { padding: 6px 14px; border-radius: 999px; background: var(--surface); color: var(--muted); font-size: 13.5px; font-weight: 700; }
    .steps li.on { background: var(--card-tint); color: var(--primary); }
    .field { margin-bottom: 14px; }
    .letter { min-height: 420px; font-size: 14.5px; }
    .letter-view { white-space: pre-wrap; line-height: 1.6; margin-top: 8px; }
    .acts { display: flex; justify-content: flex-end; gap: 8px; flex-wrap: wrap; margin-top: 16px; }
  `,
})
export class ReferralDetail {
  private readonly api = inject(Api);
  private readonly toast = inject(ToastService);
  private readonly printer = inject(PrintService);
  private readonly confirm = inject(ConfirmService);
  readonly id = input.required<string>();
  protected readonly specialties = SPECIALTIES;
  protected readonly specialty = SPECIALTY_LABEL;
  protected readonly ref = signal<ReferralRow | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly text = signal('');
  protected readonly spec = signal<Specialty>('cardiology');
  protected readonly dirty = signal(false);
  protected readonly busy = signal(false);

  constructor() {
    effect(() => {
      this.id();
      untracked(() => void this.load());
    });
  }

  async load(): Promise<void> {
    this.error.set(null);
    try {
      const r = await this.api.referral(this.id());
      this.ref.set(r);
      this.text.set(r.letterText);
      this.spec.set(r.specialty);
      this.dirty.set(false);
    } catch (e) {
      this.error.set(toApiError(e).message);
    }
  }

  protected async save(): Promise<void> {
    this.busy.set(true);
    try {
      await this.api.updateReferral(this.id(), { letterText: this.text(), specialty: this.spec() });
      this.toast.show('Draft saved.');
      await this.load();
    } catch (e) {
      this.toast.show(toApiError(e).message, 'error');
    } finally {
      this.busy.set(false);
    }
  }

  protected async setStatus(status: Referral['status']): Promise<void> {
    if (status === 'sent') {
      const ok = await this.confirm.ask({
        title: 'Mark this referral as sent?',
        message: 'The letter can’t be edited after it is sent.',
        confirmLabel: 'Mark as sent',
        art: 'clipboard',
      });
      if (!ok) return;
    }
    this.busy.set(true);
    try {
      if (this.ref()!.status === 'draft' && this.dirty()) await this.api.updateReferral(this.id(), { letterText: this.text(), specialty: this.spec() });
      await this.api.updateReferral(this.id(), { status });
      this.toast.show(status === 'sent' ? 'Referral marked as sent.' : 'Referral marked as answered.');
      await this.load();
    } catch (e) {
      this.toast.show(toApiError(e).message, 'error');
    } finally {
      this.busy.set(false);
    }
  }

  protected print(): void {
    const r = this.ref()!;
    this.printer.print(
      `Referral · ${r.patientName}`,
      `<h1>Referral to ${esc(SPECIALTY_LABEL[r.status === 'draft' ? this.spec() : r.specialty])}</h1>
       <p class="meta">${esc(r.patientName)} · file ${esc(r.patientFileNumber)} · ${new Date(r.createdAt).toLocaleDateString('en-GB')}</p>
       <div class="letter">${esc(r.status === 'draft' ? this.text() : r.letterText)}</div>${this.printer.signatureHtml()}`,
    );
  }
}
