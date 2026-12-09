import { Component, inject, ChangeDetectionStrategy } from '@angular/core';
import { Router } from '@angular/router';
import { CdkDragDrop, CdkDrag, CdkDropList } from '@angular/cdk/drag-drop';
import { ScanService } from '../../services/scan.service';
import { PdfService } from '../../services/pdf.service';
import { PageThumbnailComponent } from '../../components/page-thumbnail/page-thumbnail.component';

@Component({
  selector: 'app-page-overview',
  imports: [CdkDropList, CdkDrag, PageThumbnailComponent],
  template: `
    <div class="flex flex-col h-full bg-bg">
      <!-- Top Bar -->
      <div class="flex items-center justify-center px-4 py-3 bg-surface">
        <span class="text-text text-sm font-medium"
          >{{ scan.pageCount() }} {{ scan.pageCount() === 1 ? 'Seite' : 'Seiten' }}</span
        >
      </div>

      <!-- Page Grid -->
      <div class="flex-1 overflow-y-auto p-4">
        <div
          class="grid grid-cols-3 gap-2"
          cdkDropList
          [cdkDropListData]="scan.pages()"
          (cdkDropListDropped)="onDrop($event)"
        >
          @for (page of scan.pages(); track page.id; let i = $index) {
            <div cdkDrag (click)="previewPage(page.id)" (contextmenu)="$event.preventDefault()">
              <app-page-thumbnail [page]="page" [index]="i" (remove)="removePage(page.id)" />
            </div>
          }

          <!-- Add Page Card -->
          <button
            class="bg-surface rounded-lg border-2 border-dashed border-surface-light
                         aspect-[3/4] flex items-center justify-center text-accent text-3xl"
            (click)="goToCamera()"
          >
            +
          </button>
        </div>
      </div>

      <!-- Bottom Actions -->
      <div class="px-4 pb-8 pt-4 space-y-3 bg-bg">
        @if (scan.pageCount() > 1) {
          <div class="text-center text-text-dim text-xs">Gedr&uuml;ckt halten zum Umsortieren</div>
        }
        <button
          class="w-full py-2 text-sm text-text-muted border border-surface rounded-lg"
          (click)="goToCamera()"
        >
          Weitere Seite scannen
        </button>
        <button
          class="w-full py-3 rounded-xl bg-accent text-black text-sm font-semibold active:scale-95 transition-transform"
          [class.opacity-30]="scan.pageCount() === 0"
          [disabled]="scan.pageCount() === 0"
          (click)="goToExport()"
        >
          Exportieren
        </button>
      </div>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.Eager,
  styles: `
    :host {
      display: block;
      height: 100%;
    }
    .cdk-drag-preview {
      opacity: 0.8;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4);
      border-radius: 8px;
    }
    .cdk-drag-placeholder {
      opacity: 0.3;
    }
    [cdkDrag] {
      touch-action: none;
      -webkit-touch-callout: none;
      -webkit-user-select: none;
      user-select: none;
    }
  `,
})
export class PageOverviewPage {
  readonly scan = inject(ScanService);
  private readonly pdfService = inject(PdfService);
  private readonly router = inject(Router);

  onDrop(event: CdkDragDrop<any>): void {
    if (event.previousIndex !== event.currentIndex) {
      this.scan.reorderPages(event.previousIndex, event.currentIndex);
      this.pdfService.invalidateCache();
    }
  }

  previewPage(id: string): void {
    this.router.navigate(['/preview', id]);
  }

  removePage(id: string): void {
    this.scan.removePage(id);
    this.pdfService.invalidateCache();
  }

  goToCamera(): void {
    this.router.navigate(['/scan']);
  }

  goToExport(): void {
    this.router.navigate(['/export']);
  }
}
