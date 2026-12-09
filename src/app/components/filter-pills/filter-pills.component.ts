import { Component, input, output, ChangeDetectionStrategy } from '@angular/core';
import { FilterPreset } from '../../models/scan.models';

interface FilterOption {
  value: FilterPreset;
  label: string;
}

@Component({
  selector: 'app-filter-pills',
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <div class="flex gap-2 justify-center">
      @for (option of options; track option.value) {
        <button
          class="px-4 py-2 rounded-full text-sm font-medium transition-colors"
          [class.bg-primary]="selected() === option.value"
          [class.text-white]="selected() === option.value"
          [class.bg-surface]="selected() !== option.value"
          [class.text-text-muted]="selected() !== option.value"
          (click)="changed.emit(option.value)"
        >
          {{ option.label }}
        </button>
      }
    </div>
  `,
})
export class FilterPillsComponent {
  selected = input.required<FilterPreset>();
  changed = output<FilterPreset>();

  readonly options: FilterOption[] = [
    { value: 'auto', label: 'Auto' },
    { value: 'bw', label: 'S/W' },
    { value: 'original', label: 'Original' },
    { value: 'bright', label: 'Hell' },
  ];
}
