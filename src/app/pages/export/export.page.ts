import {
  Component,
  OnInit,
  inject,
  signal,
  computed,
  ChangeDetectionStrategy,
} from '@angular/core';
import { Router } from '@angular/router';
import { ScanService } from '../../services/scan.service';
import { PdfService, PdfQuality } from '../../services/pdf.service';
import { ShareService } from '../../services/share.service';

type ExportFormat = 'pdf' | 'jpg';

interface QualityOption {
  value: PdfQuality;
  label: string;
  description: string;
}

const QUALITY_OPTIONS: QualityOption[] = [
  { value: 'small', label: 'Klein', description: '150 DPI' },
  { value: 'medium', label: 'Mittel', description: '210 DPI' },
  { value: 'high', label: 'Hoch', description: '300 DPI' },
];

@Component({
  selector: 'app-export',
  template: `
    <div class="flex flex-col h-full bg-bg">
      <!-- Top Bar -->
      <div class="flex items-center justify-between px-4 py-3 bg-surface">
        <button class="text-accent text-sm" (click)="goBack()">&larr; Zur&uuml;ck</button>
        <span class="text-text text-sm font-medium">Export</span>
        <span></span>
      </div>

      <!-- Format Toggle -->
      <div class="flex justify-center pt-5 pb-2 px-6">
        <div class="flex bg-surface rounded-lg p-1 gap-1">
          <button
            class="px-5 py-2 rounded-md text-sm font-medium transition-colors"
            [class.bg-primary]="format() === 'pdf'"
            [class.text-white]="format() === 'pdf'"
            [class.text-text-muted]="format() !== 'pdf'"
            (click)="setFormat('pdf')"
          >
            PDF
          </button>
          <button
            class="px-5 py-2 rounded-md text-sm font-medium transition-colors"
            [class.bg-primary]="format() === 'jpg'"
            [class.text-white]="format() === 'jpg'"
            [class.text-text-muted]="format() !== 'jpg'"
            (click)="setFormat('jpg')"
          >
            JPG
          </button>
        </div>
      </div>

      <!-- Quality Toggle (PDF only) -->
      @if (format() === 'pdf') {
        <div class="flex justify-center pb-2 px-6">
          <div class="flex bg-surface rounded-lg p-1 gap-1">
            @for (opt of qualityOptions; track opt.value) {
              <button
                class="px-3 py-1.5 rounded-md text-xs font-medium transition-colors"
                [class.bg-accent]="quality() === opt.value"
                [class.text-black]="quality() === opt.value"
                [class.text-text-muted]="quality() !== opt.value"
                (click)="setQuality(opt.value)"
              >
                {{ opt.label }}
              </button>
            }
          </div>
        </div>
      }

      <!-- Preview -->
      <div class="flex-1 flex flex-col items-center justify-center p-8">
        @if (generating()) {
          <div class="text-accent text-sm">
            {{ format() === 'pdf' ? 'PDF' : 'JPG' }} wird erstellt...
          </div>
        } @else if (error()) {
          <div class="text-red-400 text-sm text-center px-4">{{ error() }}</div>
        } @else if (exportResult()) {
          <div class="w-28 h-36 bg-surface rounded-md flex items-center justify-center mb-4">
            <span class="text-accent font-semibold">{{ format() === 'pdf' ? 'PDF' : 'JPG' }}</span>
          </div>
          <div class="text-text font-semibold">{{ filename() }}</div>
          <div class="text-text-dim text-sm mt-1">
            {{ scan.pageCount() }} {{ scan.pageCount() === 1 ? 'Seite' : 'Seiten' }} &middot;
            {{ formatSize(exportResult()!.size) }}
          </div>
        }
      </div>

      <!-- Actions -->
      <div class="px-6 pb-8 space-y-3">
        <button
          class="w-full py-3.5 rounded-xl bg-surface text-accent font-semibold text-sm"
          [disabled]="!exportResult() || generating()"
          (click)="onDownload()"
        >
          Download
        </button>
        <button
          class="w-full py-3.5 rounded-xl bg-primary text-white font-semibold text-sm"
          [disabled]="!exportResult() || generating()"
          (click)="onShare()"
        >
          Teilen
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
  `,
})
export class ExportPage implements OnInit {
  readonly scan = inject(ScanService);
  readonly pdfService = inject(PdfService);
  private readonly shareService = inject(ShareService);
  private readonly router = inject(Router);

  readonly format = signal<ExportFormat>('pdf');
  readonly quality = signal<PdfQuality>('medium');
  readonly generating = signal(false);
  readonly exportResult = signal<{ blob: Blob; size: number } | null>(null);
  readonly filename = computed(() => `Dokument.${this.format()}`);
  readonly error = signal<string | null>(null);
  readonly qualityOptions = QUALITY_OPTIONS;

  async ngOnInit(): Promise<void> {
    if (this.scan.pageCount() === 0) {
      this.router.navigate(['/']);
      return;
    }
    await this.generate();
  }

  async setFormat(fmt: ExportFormat): Promise<void> {
    if (this.format() === fmt) return;
    this.format.set(fmt);
    this.exportResult.set(null);
    await this.generate();
  }

  async setQuality(q: PdfQuality): Promise<void> {
    if (this.quality() === q) return;
    this.quality.set(q);
    this.pdfService.invalidateCache();
    this.exportResult.set(null);
    await this.generate();
  }

  private async generate(): Promise<void> {
    this.generating.set(true);
    this.error.set(null);
    try {
      if (this.format() === 'pdf') {
        const result = await this.pdfService.generatePdf(this.filename(), this.quality());
        this.exportResult.set(result);
      } else {
        const result = await this.generateJpg();
        this.exportResult.set(result);
      }
    } catch (e) {
      this.exportResult.set(null);
      this.error.set('Export fehlgeschlagen. Zu viele Seiten für JPG? Versuche PDF.');
    } finally {
      this.generating.set(false);
    }
  }

  private async generateJpg(): Promise<{ blob: Blob; size: number }> {
    const pages = this.scan.pages();
    if (pages.length === 1) {
      const blob = pages[0].processedImage;
      return { blob, size: blob.size };
    }

    const bitmaps = await Promise.all(pages.map((p) => createImageBitmap(p.processedImage)));
    const maxW = Math.max(...bitmaps.map((b) => b.width));
    const totalH = bitmaps.reduce((sum, b) => sum + Math.round(b.height * (maxW / b.width)), 0);

    const canvas = new OffscreenCanvas(maxW, totalH);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, maxW, totalH);

    let y = 0;
    for (const bmp of bitmaps) {
      const scale = maxW / bmp.width;
      const h = Math.round(bmp.height * scale);
      ctx.drawImage(bmp, 0, y, maxW, h);
      y += h;
      bmp.close();
    }

    const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.92 });
    return { blob, size: blob.size };
  }

  async onShare(): Promise<void> {
    const result = this.exportResult();
    if (!result) return;
    await this.shareService.share(result.blob, this.filename());
  }

  onDownload(): void {
    const result = this.exportResult();
    if (!result) return;
    this.shareService.download(result.blob, this.filename());
  }

  goBack(): void {
    this.router.navigate(['/pages']);
  }

  formatSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
}
