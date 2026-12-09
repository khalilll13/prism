import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { toApiError } from '../../../core/api/api';
import { Api } from '../../../core/api/api.service';
import { Note } from '../../../core/api/models';
import { AuthService } from '../../../core/auth/auth.service';
import { SPECIALTY_LABEL } from '../../../core/clinical/actions';
import { ToastService } from '../../../core/ui/toast.service';
import { ButtonDirective } from '../../../shared/components/button';
import { Card } from '../../../shared/components/card';
import { Icon } from '../../../shared/components/icon';
import { ReferralStatus } from '../../../shared/components/referral-status';
import { EmptyState } from '../../../shared/components/states';
import { AppDatePipe } from '../../../shared/pipes/app-date.pipe';
import type { PatientFileData } from '../patient-file';

@Component({
  selector: 'app-notes-tab',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, ButtonDirective, Card, Icon, ReferralStatus, EmptyState, AppDatePipe],
  template: `
    <div class="grid">
      <app-card>
        <div class="card-title"><h2>Referrals</h2></div>
        @if (data().referrals.length === 0) {
          <app-empty [compact]="true" art="clipboard" title="No referrals yet" message="Refer from a screening result during a visit." />
        } @else {
          <ul class="list">
            @for (r of data().referrals; track r.id) {
              <li>
                <a class="list-row tint" [routerLink]="['/referrals', r.id]">
                  <span class="grow"><span class="name">{{ specialty[r.specialty] }}</span><br /><span class="meta">{{ r.createdAt | appDate }}</span></span>
                  <app-referral-status [status]="r.status" />
                  <app-icon class="chev" name="arrow-right" [size]="18" />
                </a>
              </li>
            }
          </ul>
        }
      </app-card>

      <app-card>
        <div class="card-title"><h2>Notes</h2></div>
        <form class="add" (submit)="$event.preventDefault(); add()">
          <label class="sr-only" for="new-note">New note</label>
          <textarea id="new-note" class="input" rows="3" placeholder="Write a note for this patient’s file…" [value]="draft()"
                    (input)="draft.set($any($event.target).value)"></textarea>
          <div class="row-end"><button appButton size="sm" type="submit" [disabled]="!draft().trim() || busy()">Add note</button></div>
        </form>
        <ul class="notes">
          @for (n of data().notes; track n.id) {
            <li>
              @if (editing() === n.id) {
                <label class="sr-only" [for]="'edit-' + n.id">Edit note</label>
                <textarea [id]="'edit-' + n.id" class="input" rows="3" [value]="editText()" (input)="editText.set($any($event.target).value)"></textarea>
                <div class="row-end">
                  <button appButton size="sm" variant="ghost" type="button" (click)="editing.set(null)">Cancel</button>
                  <button appButton size="sm" type="button" (click)="saveEdit(n)" [disabled]="!editText().trim() || busy()">Save</button>
                </div>
              } @else {
                <p class="txt">{{ n.text }}</p>
                <p class="nm">
                  {{ n.createdAt | appDate: 'datetime' }}{{ n.updatedAt !== n.createdAt ? ' · edited ' + (n.updatedAt | appDate: 'datetime') : '' }}
                  @if (n.authorId === me) { · <button class="lnk" type="button" (click)="edit(n)">Edit</button> }
                </p>
              }
            </li>
          } @empty {
            <li class="muted small">No notes yet.</li>
          }
        </ul>
      </app-card>
    </div>
  `,
  styles: `
    .grid { display: grid; grid-template-columns: 1fr 1.2fr; gap: 20px; align-items: start; }
    .tint { background: var(--surface); }
    .add { display: flex; flex-direction: column; gap: 8px; margin-bottom: 16px; }
    .row-end { display: flex; justify-content: flex-end; gap: 8px; margin-top: 6px; }
    .notes { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 10px; }
    .notes li { padding: 12px 14px; border-radius: 16px; background: var(--surface); }
    .txt { white-space: pre-wrap; }
    .nm { font-size: 12.5px; color: var(--muted); margin-top: 6px; }
    .lnk { border: 0; background: none; padding: 0; color: var(--accent); font: inherit; font-weight: 700; cursor: pointer; text-decoration: underline; }
    @media (max-width: 960px) { .grid { grid-template-columns: 1fr; } }
  `,
})
export class NotesTab {
  private readonly api = inject(Api);
  private readonly toast = inject(ToastService);
  readonly data = input.required<PatientFileData>();
  readonly changed = output<void>();
  protected readonly me = inject(AuthService).user()?.id;
  protected readonly specialty = SPECIALTY_LABEL;
  protected readonly draft = signal('');
  protected readonly busy = signal(false);
  protected readonly editing = signal<string | null>(null);
  protected readonly editText = signal('');

  protected async add(): Promise<void> {
    if (!this.draft().trim()) return;
    this.busy.set(true);
    try {
      await this.api.addNote(this.data().patient.id, this.draft().trim());
      this.draft.set('');
      this.toast.show('Note added.');
      this.changed.emit();
    } catch (e) {
      this.toast.show(toApiError(e).message, 'error');
    } finally {
      this.busy.set(false);
    }
  }
  protected edit(n: Note): void {
    this.editing.set(n.id);
    this.editText.set(n.text);
  }
  protected async saveEdit(n: Note): Promise<void> {
    this.busy.set(true);
    try {
      await this.api.updateNote(n.id, this.editText().trim());
      this.editing.set(null);
      this.toast.show('Note saved.');
      this.changed.emit();
    } catch (e) {
      this.toast.show(toApiError(e).message, 'error');
    } finally {
      this.busy.set(false);
    }
  }
}
