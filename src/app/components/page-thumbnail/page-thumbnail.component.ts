import { IconComponent } from '../icon/icon.component';
import { Component, input, output, ChangeDetectionStrategy } from '@angular/core';
import { ScanPage } from '../../models/scan.models';

@Component({
  selector: 'app-page-thumbnail',
  imports: [IconComponent],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <div
      class="bg-surface rounded-lg overflow-hidden"
      [class.ring-2]="selected()"
      [class.ring-accent]="selected()"
    >
      <div class="relative aspect-[3/4] bg-surface-light">
        <img [src]="page().thumbnail" class="w-full h-full object-cover" alt="Seite" />
        <button
          class="absolute top-1 right-1 w-6 h-6 rounded-full bg-bg/70 text-text-muted text-xs
                       flex items-center justify-center"
          (click)="$event.stopPropagation(); remove.emit()"
        >
          <app-icon name="x" [size]="14" />
        </button>
      </div>
      <div class="px-2 py-1.5 text-center text-xs text-text-muted">Seite {{ index() + 1 }}</div>
    </div>
  `,
})
export class PageThumbnailComponent {
  page = input.required<ScanPage>();
  index = input.required<number>();
  selected = input(false);
  remove = output<void>();
}
