import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { ICONS, IconShape } from './icons';

export type IconName = keyof typeof ICONS;

function attrs(a: Readonly<Record<string, string>>): string {
  return Object.entries(a)
    .map(([k, v]) => `${k}="${v}"`)
    .join(' ');
}

/** Inline SVG icon (shapes in icons.ts). Size comes from `size` (px), colour from the surrounding text colour. */
@Component({
  selector: 'app-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex shrink-0', '[innerHTML]': 'svg()', 'aria-hidden': 'true' },
  template: '',
})
export class IconComponent {
  private readonly sanitizer = inject(DomSanitizer);

  readonly name = input.required<IconName>();
  readonly size = input(20);
  readonly stroke = input(1.75);

  // The markup is built from the static icon table above, never from user input.
  readonly svg = computed(() => {
    const nodes = ICONS[this.name()] as IconShape;
    const body = nodes.map(([tag, a]) => `<${tag} ${attrs(a)}/>`).join('');
    const s = this.size();
    return this.sanitizer.bypassSecurityTrustHtml(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${this.stroke()}" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`,
    );
  });
}
