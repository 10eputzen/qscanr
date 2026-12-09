import { Component, inject, ChangeDetectionStrategy } from '@angular/core';
import { Router } from '@angular/router';
import { IconComponent } from '../../components/icon/icon.component';
import { ScanService } from '../../services/scan.service';
import { APP_VERSION } from '../../../environments/version';

@Component({
  selector: 'app-home',
  imports: [IconComponent],
  template: `
    <div class="h-full overflow-y-auto bg-bg">
      <!-- Hero -->
      <div class="flex flex-col items-center pt-16 pb-8 px-8">
        <app-icon name="file-text" [size]="56" [stroke]="1.5" class="mb-4 text-accent" />
        <h1 class="text-3xl font-bold text-text mb-2">QuickScanR</h1>
        <p class="text-text-muted text-center text-sm max-w-xs">
          Dein Dokumentenscanner im Browser. Kein Upload, keine Cloud — alles bleibt auf deinem
          Gerät.
        </p>
      </div>

      @if (scan.pageCount() > 0) {
        <!-- Scanned pages link -->
        <div class="px-6 pb-6 max-w-md mx-auto">
          <button
            class="w-full flex items-center gap-4 bg-surface rounded-lg px-5 py-4 active:bg-surface/80 transition-colors"
            (click)="goToPages()"
          >
            <app-icon name="files" [size]="26" class="text-accent" />
            <div class="text-left">
              <div class="text-sm text-text font-medium">
                {{ scan.pageCount() }} {{ scan.pageCount() === 1 ? 'Seite' : 'Seiten' }}
              </div>
              <div class="text-xs text-text-muted">Tippen zum Anzeigen</div>
            </div>
            <app-icon name="chevron-right" [size]="18" class="ml-auto text-text-dim" />
          </button>
        </div>
      } @else {
        <!-- Features -->
        <div class="px-6 pb-6 max-w-md mx-auto space-y-3">
          <div class="flex items-center gap-3 bg-surface rounded-lg px-4 py-3">
            <app-icon name="scan-line" [size]="20" class="text-accent" />
            <span class="text-xs text-text-muted">Automatische Randerkennung & Erfassung</span>
          </div>
          <div class="flex items-center gap-3 bg-surface rounded-lg px-4 py-3">
            <app-icon name="crop" [size]="20" class="text-accent" />
            <span class="text-xs text-text-muted">Perspektivkorrektur per OpenCV im Browser</span>
          </div>
          <div class="flex items-center gap-3 bg-surface rounded-lg px-4 py-3">
            <app-icon name="sliders" [size]="20" class="text-accent" />
            <span class="text-xs text-text-muted">Filter, Auto-Enhance & Kontrastregler</span>
          </div>
          <div class="flex items-center gap-3 bg-surface rounded-lg px-4 py-3">
            <app-icon name="files" [size]="20" class="text-accent" />
            <span class="text-xs text-text-muted">Mehrseitige PDF- & JPG-Exports</span>
          </div>
          <div class="flex items-center gap-3 bg-surface rounded-lg px-4 py-3">
            <app-icon name="lock" [size]="20" class="text-accent" />
            <span class="text-xs text-text-muted"
              >100% lokal & offline-fähig — kein Server, kein Upload</span
            >
          </div>
        </div>
      }

      <!-- CTA -->
      <div class="flex flex-col items-center px-8 pb-8">
        <button
          class="px-8 py-4 rounded-2xl bg-primary text-white text-lg font-medium
                       active:scale-95 transition-transform w-full max-w-xs"
          (click)="startScan()"
        >
          Jetzt scannen
        </button>
      </div>

      <span class="block text-center pb-4 text-text-dim/40 text-[10px]">v{{ version }}</span>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.Eager,
  styles: `
    :host {
      display: block;
      height: 100%;
    }
  `,
})
export class HomePage {
  readonly version = APP_VERSION;
  readonly scan = inject(ScanService);
  private readonly router = inject(Router);

  startScan(): void {
    this.router.navigate(['/scan']);
  }

  goToPages(): void {
    this.router.navigate(['/pages']);
  }
}
