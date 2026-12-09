import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { homeFor } from '../../core/auth/guards';
import { ButtonDirective } from '../../shared/components/button';
import { IconDisc } from '../../shared/components/icon-disc';

@Component({
  selector: 'app-not-found',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, ButtonDirective, IconDisc],
  template: `
    <div class="nf">
      <app-icon-disc name="microscope" [size]="150" />
      <h1>We couldn’t find that page</h1>
      <p class="muted">The link may be old, or the page may have moved.</p>
      <a appButton [routerLink]="home">Go to the home page</a>
    </div>
  `,
  styles: `.nf { min-height: 80vh; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; text-align: center; padding: 24px; }`,
})
export class NotFound {
  protected readonly home = homeFor(inject(AuthService).role());
}
