import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { toApiError } from '../../core/api/api';
import { Api } from '../../core/api/api.service';
import { Patient, Screening, Specialty, VisitValues } from '../../core/api/models';
import { AuthService } from '../../core/auth/auth.service';
import {
  SPECIALTIES, SPECIALTY_FOR, SPECIALTY_LABEL, SUGGESTED_TEST, buildLetter, reasonText, resultSummary, testsForMissing,
} from '../../core/clinical/actions';
import { ageAt } from '../../core/clinical/derived';
import { fieldLabel } from '../../core/clinical/fields';
import { DISEASE_ILLUSTRATION, DISEASE_LABEL } from '../../core/ui/illustrations';
import { PrintService, esc } from '../../core/ui/print.service';
import { ToastService } from '../../core/ui/toast.service';
import { ButtonDirective } from '../../shared/components/button';
import { Dialog } from '../../shared/components/dialog';
import { Icon } from '../../shared/components/icon';
import { IconDisc } from '../../shared/components/icon-disc';

export interface ActionRequest {
  mode: 'refer' | 'order' | 'note' | 'dismiss';
  screening: Screening | null;
  /** For "order the missing tests" from a readiness card. */
  missing?: string[];
  disease?: Screening['disease'];
}

@Component({
  selector: 'app-action-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Dialog, ButtonDirective, Icon, IconDisc],
  template: `
    <app-dialog [open]="!!req()" labelId="act-title" (dismiss)="cancel.emit()">
      @if (req(); as r) {
        <div class="head">
          <app-icon-disc [name]="art()" [size]="56" />
          <div>
            <h2 id="act-title">{{ title() }}</h2>
            <p class="muted small">{{ patient().firstName }} {{ patient().lastName }} · {{ patient().fileNumber }}</p>
          </div>
        </div>
        @if (error()) { <div class="banner banner-warn" role="alert"><app-icon name="alert" [size]="18" /><strong>{{ error() }}</strong></div> }

        @switch (r.mode) {
          @case ('refer') {
            <div class="field">
              <label for="spec">Specialty</label>
              <select id="spec" class="input" [value]="specialty()" (change)="specialty.set($any($event.target).value)">
                @for (s of specialties; track s) { <option [value]="s">{{ specialtyLabel[s] }}</option> }
              </select>
            </div>
            <div class="field">
              <label for="letter">Letter</label>
              <textarea id="letter" class="input letter" [value]="text()" (input)="text.set($any($event.target).value)"></textarea>
              <span class="field-hint">Pre-filled with the patient, the values used and the reasons. Edit freely.</span>
            </div>
          }
          @case ('order') {
            <div class="field">
              <label for="test">Test to order</label>
              <input id="test" class="input" [value]="text()" (input)="text.set($any($event.target).value)" />
              @if (fields().length) { <span class="field-hint">Fills in: {{ fieldNames() }}</span> }
            </div>
            <div class="field">
              <label for="due">Due date</label>
              <input id="due" class="input" type="date" [value]="due()" [min]="today" (change)="due.set($any($event.target).value)" />
            </div>
            <label class="chk"><input type="checkbox" [checked]="printIt()" (change)="printIt.set($any($event.target).checked)" /> Print a lab request</label>
          }
          @case ('note') {
            <div class="field">
              <label for="note">Note for the patient’s file</label>
              <textarea id="note" class="input" rows="5" [value]="text()" (input)="text.set($any($event.target).value)"></textarea>
            </div>
          }
          @case ('dismiss') {
            <p class="muted">The result stays in the history, marked as dismissed.</p>
            <div class="field">
              <label for="why">Reason (optional)</label>
              <textarea id="why" class="input" rows="3" placeholder="e.g. Already followed by a specialist" [value]="text()" (input)="text.set($any($event.target).value)"></textarea>
            </div>
          }
        }

        <div class="acts">
          <button appButton variant="ghost" type="button" (click)="cancel.emit()">Cancel</button>
          @if (r.mode === 'refer') {
            <button appButton variant="secondary" type="button" (click)="printLetter()">Print</button>
            <button appButton variant="secondary" type="button" (click)="save(false)" [disabled]="busy()">Save draft</button>
            <button appButton type="button" (click)="save(true)" [disabled]="busy()">Save and mark as sent</button>
          } @else {
            <button appButton type="button" (click)="save(false)" [disabled]="busy() || (r.mode !== 'dismiss' && !text().trim())">
              @if (busy()) { <span class="btn-spinner" aria-hidden="true"></span> }
              {{ r.mode === 'order' ? 'Add to follow-ups' : r.mode === 'note' ? 'Add note' : 'Dismiss result' }}
            </button>
          }
        </div>
      }
    </app-dialog>
  `,
  styles: `
    :host ::ng-deep dialog { width: min(640px, calc(100vw - 32px)); }
    .head { display: flex; align-items: center; gap: 14px; margin-bottom: 16px; }
    .field { margin-bottom: 14px; }
    .letter { min-height: 300px; font-size: 14px; }
    .chk { display: flex; align-items: center; gap: 8px; font-weight: 700; font-size: 14px; cursor: pointer; }
    .chk input { accent-color: var(--primary); width: 17px; height: 17px; }
    .acts { display: flex; justify-content: flex-end; gap: 8px; flex-wrap: wrap; margin-top: 18px; }
  `,
})
export class ActionDialog {
  private readonly api = inject(Api);
  private readonly toast = inject(ToastService);
  private readonly printer = inject(PrintService);
  private readonly auth = inject(AuthService);
  readonly req = input<ActionRequest | null>(null);
  readonly patient = input.required<Patient>();
  readonly values = input.required<VisitValues>();
  readonly done = output<void>();
  readonly cancel = output<void>();

  protected readonly specialties = SPECIALTIES;
  protected readonly specialtyLabel = SPECIALTY_LABEL;
  protected readonly today = new Date().toISOString().slice(0, 10);
  protected readonly text = signal('');
  protected readonly specialty = signal<Specialty>('cardiology');
  protected readonly due = signal(new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10));
  protected readonly printIt = signal(true);
  protected readonly fields = signal<string[]>([]);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  private readonly disease = computed(() => this.req()?.screening?.disease ?? this.req()?.disease ?? 'heart');
  protected readonly art = computed(() =>
    this.req()?.mode === 'order' ? 'specimen-tube' : this.req()?.mode === 'note' ? 'clipboard' : DISEASE_ILLUSTRATION[this.disease()],
  );
  protected readonly title = computed(() => {
    const r = this.req();
    const d = DISEASE_LABEL[this.disease()];
    switch (r?.mode) {
      case 'refer': return `Refer for ${d.toLowerCase()}`;
      case 'order': return r.missing ? `Order missing tests · ${d}` : `Order a test · ${d}`;
      case 'note': return `Note in file · ${d}`;
      default: return `Dismiss the ${d.toLowerCase()} result`;
    }
  });
  protected readonly fieldNames = computed(() => this.fields().map((k) => fieldLabel(k)).join(', '));

  constructor() {
    // Pre-fill each time a request opens.
    effect(() => {
      const r = this.req();
      if (!r) return;
      untracked(() => this.prefill(r));
    });
  }

  private prefill(r: ActionRequest): void {
    this.error.set(null);
    const s = r.screening;
    const prefs = this.auth.user()!.preferences;
    if (r.mode === 'refer' && s) {
      this.specialty.set(SPECIALTY_FOR[s.disease]);
      this.text.set(buildLetter(this.patient(), this.auth.user(), s, this.values(), prefs));
    } else if (r.mode === 'order') {
      const t = r.missing?.length ? testsForMissing(r.missing) : SUGGESTED_TEST[this.disease()];
      this.text.set(t.label);
      this.fields.set(t.fields);
      this.printIt.set(true);
    } else if (r.mode === 'note' && s) {
      this.text.set(
        `${DISEASE_LABEL[s.disease]} screening: ${resultSummary(s)}. ` +
          `Main reasons: ${s.reasons.slice(0, 3).map((x) => x.label.toLowerCase()).join(', ')}.`,
      );
    } else {
      this.text.set('');
    }
  }

  protected async save(markSent: boolean): Promise<void> {
    const r = this.req();
    if (!r) return;
    this.busy.set(true);
    this.error.set(null);
    const p = this.patient();
    try {
      switch (r.mode) {
        case 'refer': {
          const ref = await this.api.createReferral({ patientId: p.id, screeningId: r.screening?.id ?? null, specialty: this.specialty(), letterText: this.text() });
          if (markSent) await this.api.updateReferral(ref.id, { status: 'sent' });
          if (r.screening) await this.api.setScreeningAction(r.screening.id, 'referred');
          this.toast.show(markSent ? `Referral to ${SPECIALTY_LABEL[this.specialty()]} marked as sent.` : 'Referral saved as a draft.');
          break;
        }
        case 'order': {
          await this.api.addFollowUp(p.id, { type: 'test', label: this.text().trim(), fields: this.fields(), dueDate: this.due() || null, screeningId: r.screening?.id ?? null });
          if (r.screening) await this.api.setScreeningAction(r.screening.id, 'test_ordered');
          if (this.printIt()) this.printLabRequest();
          this.toast.show('Test added to the patient’s follow-ups.');
          break;
        }
        case 'note': {
          await this.api.addNote(p.id, this.text().trim());
          if (r.screening) await this.api.setScreeningAction(r.screening.id, 'noted');
          this.toast.show('Note added to the file.');
          break;
        }
        case 'dismiss': {
          if (r.screening) await this.api.setScreeningAction(r.screening.id, 'dismissed', this.text().trim() || null);
          this.toast.show('Result dismissed.', 'info');
          break;
        }
      }
      this.done.emit();
    } catch (e) {
      this.error.set(toApiError(e).message);
    } finally {
      this.busy.set(false);
    }
  }

  protected printLetter(): void {
    const p = this.patient();
    this.printer.print(
      `Referral · ${p.firstName} ${p.lastName}`,
      `<h1>Referral to ${esc(SPECIALTY_LABEL[this.specialty()])}</h1>
       <p class="meta">${esc(p.firstName)} ${esc(p.lastName)} · born ${esc(p.dateOfBirth)} · file ${esc(p.fileNumber)} · ${new Date().toLocaleDateString('en-GB')}</p>
       <div class="letter">${esc(this.text())}</div>${this.printer.signatureHtml()}`,
    );
  }

  private printLabRequest(): void {
    const p = this.patient();
    const s = this.req()?.screening;
    this.printer.print(
      `Lab request · ${p.firstName} ${p.lastName}`,
      `<h1>Laboratory request</h1>
       <p class="meta">Requested ${new Date().toLocaleDateString('en-GB')}${this.due() ? ' · please perform by ' + new Date(this.due()).toLocaleDateString('en-GB') : ''}</p>
       <table><tbody>
         <tr><th>Patient</th><td>${esc(p.firstName)} ${esc(p.lastName)} (${p.sex === 'female' ? 'F' : 'M'}, ${ageAt(p.dateOfBirth)} y)</td></tr>
         <tr><th>Date of birth</th><td>${esc(p.dateOfBirth)}</td></tr>
         <tr><th>File number</th><td>${esc(p.fileNumber)}</td></tr>
         <tr><th>Tests</th><td><strong>${esc(this.text())}</strong>${this.fields().length ? '<br />' + esc(this.fieldNames()) : ''}</td></tr>
         ${s ? `<tr><th>Clinical context</th><td>${esc(DISEASE_LABEL[s.disease])} screening: <strong>${esc(resultSummary(s))}</strong><br />${s.reasons.slice(0, 3).map((x, i) => esc(reasonText(s, x, i === 0))).join('<br />')}</td></tr>` : ''}
         <tr><th>Allergies</th><td>${esc(p.allergies || 'None recorded')}</td></tr>
       </tbody></table>
       <h2>Results</h2><div class="box"></div>${this.printer.signatureHtml()}`,
    );
  }
}
