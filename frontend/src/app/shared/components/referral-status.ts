import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { Referral } from '../../core/api/models';
import { Pill } from './pill';

@Component({
  selector: 'app-referral-status',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Pill],
  template: `
    @switch (status()) {
      @case ('draft') { <app-pill tone="outline">Draft</app-pill> }
      @case ('sent') { <app-pill tone="line">Sent</app-pill> }
      @case ('answered') { <app-pill tone="success">Answered</app-pill> }
    }
  `,
})
export class ReferralStatus {
  readonly status = input.required<Referral['status']>();
}
