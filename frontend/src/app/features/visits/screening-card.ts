import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Readiness, Referral, Screening } from '../../core/api/models';
import { ACTION_LABEL, SPECIALTY_LABEL, reasonSentence } from '../../core/clinical/actions';
import { fieldLabel } from '../../core/clinical/fields';
import { DECISION_SUPPORT_LABEL, Disease } from '../../core/config';
import { DISEASE_ILLUSTRATION, DISEASE_LABEL } from '../../core/ui/illustrations';
import { ButtonDirective } from '../../shared/components/button';
import { Icon } from '../../shared/components/icon';
import { IconDisc } from '../../shared/components/icon-disc';
import { Pill } from '../../shared/components/pill';
import { RiskBadge } from '../../shared/components/risk-badge';

export type CardAction = 'refer' | 'order' | 'note' | 'dismiss';

@Component({
  selector: 'app-screening-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, ButtonDirective, Icon, IconDisc, Pill, RiskBadge],
  host: { class: 'sc', '[attr.data-state]': 'result() ? "result" : readiness().state', '[id]': "'card-' + disease()" },
  template: `
    <div class="hd">
      <app-icon-disc [name]="art()" [size]="52" />
      <div class="ht">
        <h3>{{ name() }}</h3>
        @if (!result()) {
          @switch (readiness().state) {
            @case ('ready') { <p class="st ok"><app-icon name="check" [size]="14" [stroke]="2.6" /> Ready to run</p> }
            @case ('missing') {
              <p class="st miss">{{ readiness().anyOf ? 'One value needed' : readiness().missing.length + ' value' + (readiness().missing.length > 1 ? 's' : '') + ' missing' }}</p>
            }
            @default { <p class="st ns">Not started · {{ readiness().missing.length }} values missing</p> }
          }
        } @else if (kind() === 'guideline') {
          <p class="st gl">Guideline check, not a model</p>
        }
      </div>
      @if (result(); as r) {
        @if (r.level) { <app-risk-badge [level]="r.level" size="lg" suffix=" risk" /> }
      }
    </div>

    @if (result(); as r) {
      @if (kind() === 'skin') {
        <div class="cond">
          @for (c of r.topConditions ?? []; track c.label; let i = $index) {
            <div class="crow" [class.first]="i === 0">
              <span class="cl">{{ i === 0 ? 'Most likely: ' : '' }}{{ c.label }}</span>
              <span class="cp">{{ pct(c.probability) }}</span>
              <span class="cbar" aria-hidden="true"><span [style.width.%]="c.probability * 100"></span></span>
            </div>
          }
        </div>
        <p class="detail">{{ r.suggestion }}</p>
      } @else if (kind() === 'guideline') {
        <p class="est">{{ r.note ?? 'Prism’s diabetes model was trained on women only.' }} The ADA thresholds are used instead.</p>
      } @else {
        <p class="est">Estimated risk <strong>{{ pct(r.probability ?? 0) }}</strong></p>
      }

      @if (stale()) {
        <div class="banner banner-warn stale" role="status">
          <app-icon name="info" [size]="16" />
          <span>Values changed since this result.</span>
          @if (!readonly()) { <button appButton size="sm" variant="secondary" type="button" (click)="run.emit()" [disabled]="busy() || readiness().state !== 'ready'">Run again</button> }
        </div>
      }

      <p class="rh">{{ kind() === 'guideline' ? 'Values checked' : 'Main reasons' }}</p>
      <ul class="reasons">
        @for (x of r.reasons.slice(0, 3); track x.feature + $index; let i = $index) {
          <li [attr.data-dir]="x.direction">
            <span class="ri" aria-hidden="true"><app-icon [name]="x.direction === 'up' ? 'arrow-up' : 'arrow-down'" [size]="14" [stroke]="2.6" /></span>
            <span>{{ sentence(x, i === 0) }}</span>
          </li>
        }
      </ul>
      @if (r.note && r.kind !== 'guideline') {
        <p class="typ unusual">{{ r.note }}</p>
      }
      @if (r.filledWithTypical?.length) {
        <p class="typ">Not entered, so a typical value was used: {{ r.filledWithTypical!.join(', ') }}.</p>
      }
      @if (kind() !== 'guideline' && r.reasons.length > 3) {
        <button type="button" class="why" (click)="why.set(!why())" [attr.aria-expanded]="why()" [attr.aria-controls]="'why-' + disease()">
          <app-icon name="search" [size]="15" /> Why this result? <app-icon [name]="why() ? 'arrow-up' : 'arrow-down'" [size]="13" />
        </button>
      }
      @if (why()) {
        <div class="whyp" [id]="'why-' + disease()">
          <p class="small muted">Every value that moved this result, strongest first.</p>
          <ul>
            @for (x of r.reasons; track x.feature + $index) {
              <li>
                <span class="wl">{{ x.label }}</span>
                <span class="wd" [attr.data-dir]="x.direction">{{ effect(x) }}</span>
                <span class="bar" aria-hidden="true"><span [style.width.%]="(x.weight / maxW()) * 100" [attr.data-dir]="x.direction"></span></span>
              </li>
            }
          </ul>
        </div>
      }
      <p class="disc">{{ disclaimer }}</p>

      @if (r.action) {
        <div class="taken">
          <app-pill [tone]="r.action === 'dismissed' ? 'outline' : 'success'"><app-icon name="check" [size]="13" [stroke]="2.6" /> {{ actionLabel[r.action] }}</app-pill>
          @if (referral(); as ref) { <a [routerLink]="['/referrals', ref.id]" class="small">{{ specialty[ref.specialty] }} letter · {{ ref.status }}</a> }
          @if (r.actionNote) { <span class="small muted">“{{ r.actionNote }}”</span> }
        </div>
      }
      @if (!readonly()) {
        <div class="acts" role="group" [attr.aria-label]="'Actions for the ' + name() + ' result'">
          <button appButton size="sm" [variant]="urgent() ? 'coral' : 'secondary'" type="button" (click)="act.emit('refer')">Refer</button>
          <button appButton size="sm" variant="secondary" type="button" (click)="act.emit('order')">Order a test</button>
          <button appButton size="sm" variant="secondary" type="button" (click)="act.emit('note')">Note in file</button>
          <button appButton size="sm" variant="ghost" type="button" (click)="act.emit('dismiss')">Dismiss</button>
        </div>
      }
    } @else {
      @if (sexNote()) { <p class="small muted">{{ sexNote() }}</p> }
      @switch (readiness().state) {
        @case ('ready') {
          @if (!readonly()) {
            <button appButton size="sm" type="button" (click)="run.emit()" [disabled]="busy()">
              @if (busy()) { <span class="btn-spinner" aria-hidden="true"></span> Running… } @else { {{ sexNote() ? 'Run guideline check' : 'Run screening' }} }
            </button>
          } @else { <p class="small muted">Not run during this visit.</p> }
        }
        @case ('missing') {
          @if (readiness().anyOf) { <p class="small">Add one of these:</p> }
          <ul class="miss-list">
            @for (k of readiness().missing; track k) {
              <li><button type="button" class="add" (click)="goTo.emit(k)" [disabled]="readonly()">Add {{ label(k) }}</button></li>
            }
          </ul>
          @if (!readonly()) { <button appButton size="sm" variant="ghost" type="button" (click)="orderMissing.emit()">Order {{ readiness().missing.length > 1 && !readiness().anyOf ? 'these tests' : 'this test' }}</button> }
        }
        @default {
          <button type="button" class="why" (click)="showAll.set(!showAll())" [attr.aria-expanded]="showAll()">
            {{ showAll() ? 'Hide' : 'Show' }} what’s needed <app-icon [name]="showAll() ? 'arrow-up' : 'arrow-down'" [size]="13" />
          </button>
          @if (showAll()) {
            <ul class="miss-list">
              @for (k of readiness().missing; track k) {
                <li><button type="button" class="add" (click)="goTo.emit(k)" [disabled]="readonly()">Add {{ label(k) }}</button></li>
              }
            </ul>
            @if (!readonly()) { <button appButton size="sm" variant="ghost" type="button" (click)="orderMissing.emit()">Order the missing tests</button> }
          }
        }
      }
    }
  `,
  styleUrl: './screening-card.scss',
})
export class ScreeningCard {
  readonly disease = input.required<Disease>();
  readonly readiness = input.required<Readiness>();
  readonly result = input<Screening | undefined>(undefined);
  readonly referral = input<Referral | undefined>(undefined);
  readonly stale = input(false);
  readonly busy = input(false);
  readonly readonly = input(false);
  /** Diabetes card for a man: the guideline check. */
  readonly sexNote = input<string | null>(null);
  readonly run = output<void>();
  readonly goTo = output<string>();
  readonly act = output<CardAction>();
  readonly orderMissing = output<void>();

  protected readonly why = signal(false);
  protected readonly showAll = signal(false);
  protected readonly disclaimer = DECISION_SUPPORT_LABEL;
  protected readonly actionLabel = ACTION_LABEL;
  protected readonly specialty = SPECIALTY_LABEL;
  protected readonly name = computed(() => DISEASE_LABEL[this.disease()]);
  protected readonly art = computed(() => DISEASE_ILLUSTRATION[this.disease()]);
  protected readonly kind = computed<'risk' | 'guideline' | 'skin'>(() => {
    const r = this.result();
    if (r?.kind === 'guideline') return 'guideline';
    return this.disease() === 'skin' ? 'skin' : 'risk';
  });
  protected readonly urgent = computed(() => {
    const r = this.result();
    return r?.level === 'high' || (this.disease() === 'skin' && !!r?.suggestRefer);
  });
  protected readonly maxW = computed(() => Math.max(0.01, ...(this.result()?.reasons.map((r) => r.weight ?? 0) ?? [0])));

  protected pct(p: number): string {
    return Math.round(p * 100) + '%';
  }
  protected label(k: string): string {
    return fieldLabel(k);
  }
  protected sentence(r: Screening['reasons'][number], first: boolean): string {
    if (this.kind() === 'guideline') return r.label;
    if (this.kind() === 'skin') return `${r.label} ${this.effect(r)}`;
    return reasonSentence(r, first);
  }
  protected effect(r: Screening['reasons'][number]): string {
    if (this.kind() === 'skin') {
      const top = this.result()?.topConditions?.[0]?.label ?? 'this condition';
      return r.direction === 'up' ? `pointed towards ${top}` : `pointed away from ${top}`;
    }
    return r.direction === 'up' ? 'raised the risk' : 'lowered the risk';
  }
}
