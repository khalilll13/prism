import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { APP_NAME, DECISION_SUPPORT_LABEL, DISEASES } from '../../core/config';
import { ThemeService } from '../../core/theme/theme.service';
import { DISEASE_ILLUSTRATION, DISEASE_LABEL, ILLUSTRATIONS, IllustrationName } from '../../core/ui/illustrations';
import { ToastService } from '../../core/ui/toast.service';
import { ButtonDirective } from '../../shared/components/button';
import { Card } from '../../shared/components/card';
import { Icon } from '../../shared/components/icon';
import { IconDisc } from '../../shared/components/icon-disc';
import { Logo } from '../../shared/components/logo';
import { Pill } from '../../shared/components/pill';
import { RiskBadge } from '../../shared/components/risk-badge';
import { ThemeToggle } from '../../shared/components/theme-toggle';

const TOKENS = ['--bg', '--surface', '--card', '--card-tint', '--line', '--field-border', '--accent', '--primary', '--ink', '--muted', '--coral', '--coral-text', '--warm'];

/** Stage 1 review page: tokens and base components in the current theme. Mock mode only. */
@Component({
  selector: 'app-design-gallery',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, ButtonDirective, Card, Icon, IconDisc, Logo, Pill, RiskBadge, ThemeToggle],
  templateUrl: './design-gallery.html',
  styleUrl: './design-gallery.scss',
})
export class DesignGallery {
  private readonly theme = inject(ThemeService);
  protected readonly toast = inject(ToastService);
  protected readonly appName = APP_NAME;
  protected readonly disclaimer = DECISION_SUPPORT_LABEL;
  protected readonly illustrations = Object.entries(ILLUSTRATIONS) as [IllustrationName, string][];
  protected readonly diseases = DISEASES.map((d) => ({ d, art: DISEASE_ILLUSTRATION[d], label: DISEASE_LABEL[d] }));
  protected readonly swatches = signal<{ name: string; value: string }[]>([]);
  protected readonly themeName = computed(() => this.theme.effective());

  constructor() {
    effect(() => {
      this.theme.effective(); // re-read computed colours when the theme changes
      requestAnimationFrame(() => {
        const cs = getComputedStyle(document.documentElement);
        this.swatches.set(TOKENS.map((name) => ({ name, value: cs.getPropertyValue(name).trim().toUpperCase() })));
      });
    });
  }
}
