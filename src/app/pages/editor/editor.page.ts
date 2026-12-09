import { IconComponent } from '../../components/icon/icon.component';
import {
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  inject,
  input,
  signal,
  viewChild,
  ChangeDetectionStrategy,
} from '@angular/core';
import { Router } from '@angular/router';
import { ScanService } from '../../services/scan.service';
import { ImageProcessingService } from '../../services/image-processing.service';
import { EdgeDetectionService } from '../../services/edge-detection.service';
import { PdfService } from '../../services/pdf.service';
import { FilterPillsComponent } from '../../components/filter-pills/filter-pills.component';
import { FilterPreset, FilterSettings, Point } from '../../models/scan.models';

type EditorMode = 'crop' | 'rotate' | 'filter';

@Component({
  selector: 'app-editor',
  imports: [FilterPillsComponent, IconComponent],
  template: `
    <div class="flex flex-col h-full bg-bg">
      <!-- Top Bar -->
      <div class="flex items-center justify-center px-4 py-3 bg-surface">
        <span class="text-text-muted text-sm">
          @switch (mode()) {
            @case ('crop') {
              Zuschnitt
            }
            @case ('rotate') {
              Drehen
            }
            @case ('filter') {
              Bearbeiten
            }
          }
        </span>
      </div>

      <!-- Image Preview -->
      <div class="flex-1 min-h-0 flex items-center justify-center p-4 overflow-hidden relative">
        @if (mode() === 'crop') {
          <div
            class="relative max-w-full max-h-full"
            #cropContainer
            (contextmenu)="$event.preventDefault()"
          >
            @if (originalUrl()) {
              <img
                [src]="originalUrl()"
                class="max-w-full max-h-full object-contain rounded-sm select-none pointer-events-none"
                draggable="false"
                #cropImage
                (load)="onCropImageLoad()"
                alt="Original"
              />
            }
            <canvas #cropCanvas class="absolute inset-0 w-full h-full pointer-events-none"></canvas>
            @for (corner of cropCorners(); track $index; let i = $index) {
              <div
                class="absolute w-11 h-11 -ml-[22px] -mt-[22px] rounded-full touch-none"
                [style.left.px]="corner.screenX"
                [style.top.px]="corner.screenY"
                (pointerdown)="onCornerDown($event, i)"
              >
                <div
                  class="absolute inset-2 rounded-full bg-accent border-2 border-white shadow-lg"
                ></div>
              </div>
            }
          </div>
        } @else if (mode() === 'rotate') {
          @if (previewUrl()) {
            <div class="flex items-center justify-center w-full h-full overflow-hidden">
              <img
                [src]="previewUrl()"
                class="max-w-[85%] max-h-[85%] object-contain rounded-sm transition-transform"
                [style.transform]="'rotate(' + rotateAngle() + 'deg)'"
                alt="Scan"
              />
            </div>
          }
        } @else {
          @if (previewUrl()) {
            <img
              [src]="previewUrl()"
              class="max-w-full max-h-full object-contain rounded-sm"
              alt="Scan"
            />
          }
        }
        @if (processing()) {
          <div class="absolute inset-0 flex items-center justify-center bg-bg/50">
            <div class="text-accent text-sm">Wird verarbeitet...</div>
          </div>
        }
      </div>

      <!-- Controls -->
      <div class="px-4 pb-8 pt-4 space-y-3 bg-bg">
        @switch (mode()) {
          @case ('crop') {
            <button
              class="w-full py-2 text-sm text-text-muted border border-surface rounded-lg"
              (click)="retake()"
            >
              Neu aufnehmen
            </button>
            <button
              class="w-full py-3 rounded-xl bg-accent text-black text-sm font-semibold active:scale-95 transition-transform"
              (click)="applyCrop()"
            >
              Weiter
            </button>
          }

          @case ('rotate') {
            <!-- Quick rotate buttons -->
            <div class="flex items-center justify-center gap-4 pb-1">
              <button
                class="w-12 h-12 rounded-full bg-surface flex items-center justify-center text-text text-lg"
                (click)="quickRotate(-90)"
              >
                <app-icon name="rotate-ccw" [size]="22" />
              </button>
              <button
                class="px-3 py-1.5 rounded-lg bg-surface text-text-muted text-xs"
                (click)="resetRotation()"
              >
                {{ rotateAngle().toFixed(1) }}°
              </button>
              <button
                class="w-12 h-12 rounded-full bg-surface flex items-center justify-center text-text text-lg"
                (click)="quickRotate(90)"
              >
                <app-icon name="rotate-cw" [size]="22" />
              </button>
            </div>

            <!-- Rotation dial -->
            <div
              class="relative h-16 flex items-center justify-center touch-none select-none"
              #rotationDial
              (pointerdown)="onDialDown($event)"
              (pointermove)="onDialMove($event)"
              (pointerup)="onDialUp($event)"
              (pointercancel)="onDialUp($event)"
            >
              <!-- Tick marks -->
              <div
                class="absolute inset-x-0 flex items-center justify-center h-full overflow-hidden"
              >
                @for (tick of dialTicks; track tick) {
                  <div
                    class="absolute h-full flex flex-col items-center justify-end pb-1"
                    [style.left]="'calc(50% + ' + (tick - rotateAngle()) * 3 + 'px)'"
                  >
                    <div
                      class="w-px bg-surface-light"
                      [class.h-6]="tick % 5 !== 0"
                      [class.h-9]="tick % 5 === 0"
                      [class.bg-accent]="tick === 0"
                      [class.w-0.5]="tick === 0"
                    ></div>
                    @if (tick % 10 === 0) {
                      <span class="text-[10px] text-text-dim mt-0.5">{{ tick }}°</span>
                    }
                  </div>
                }
              </div>
              <!-- Center indicator -->
              <div
                class="absolute left-1/2 -translate-x-1/2 top-0 w-0.5 h-8 bg-accent z-10 rounded-full"
              ></div>
            </div>

            <button
              class="w-full py-2 text-sm text-text-muted border border-surface rounded-lg"
              [class.opacity-30]="rotateAngle() === 0"
              [disabled]="rotateAngle() === 0"
              (click)="resetRotation()"
            >
              Zur&uuml;cksetzen
            </button>
            <div class="flex gap-2">
              <button
                class="flex-1 py-2 text-sm text-text-muted border border-surface rounded-lg"
                (click)="cancelRotate()"
              >
                Abbrechen
              </button>
              <button
                class="flex-1 py-3 rounded-xl bg-accent text-black text-sm font-semibold active:scale-95 transition-transform"
                (click)="applyRotation()"
              >
                Anwenden
              </button>
            </div>
          }

          @case ('filter') {
            <app-filter-pills
              [selected]="currentFilter().preset"
              (changed)="onPresetChange($event)"
            />

            <div class="px-2">
              <div class="flex justify-between text-xs text-text-dim mb-1">
                <span>Kontrast</span>
                <span>{{ currentFilter().contrast }}%</span>
              </div>
              <input
                type="range"
                min="0"
                max="100"
                [value]="currentFilter().contrast"
                (input)="onContrastChange($event)"
                class="w-full accent-accent h-1"
              />
            </div>

            <div class="flex gap-2">
              @if (hasCorners()) {
                <button
                  class="flex-1 py-2 text-sm text-text-muted border border-surface rounded-lg"
                  (click)="enterCropMode()"
                >
                  Zuschnitt
                </button>
              }
              <button
                class="flex-1 py-2 text-sm text-text-muted border border-surface rounded-lg"
                (click)="enterRotateMode()"
              >
                Drehen
              </button>
            </div>
            <button
              class="w-full py-3 rounded-xl bg-accent text-black text-sm font-semibold active:scale-95 transition-transform"
              (click)="onDone()"
            >
              Fertig
            </button>
          }
        }
      </div>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.Eager,
  styles: `
    :host {
      display: block;
      height: 100%;
      -webkit-touch-callout: none;
    }
    input[type='range'] {
      -webkit-appearance: none;
      appearance: none;
      background: #1e293b;
      border-radius: 2px;
      outline: none;
    }
    input[type='range']::-webkit-slider-thumb {
      -webkit-appearance: none;
      width: 20px;
      height: 20px;
      border-radius: 50%;
      background: #14b8a6;
      cursor: pointer;
    }
  `,
})
export class EditorPage implements OnInit, OnDestroy {
  id = input.required<string>();

  private readonly scan = inject(ScanService);
  private readonly imageProcessing = inject(ImageProcessingService);
  private readonly edgeDetection = inject(EdgeDetectionService);
  private readonly pdfService = inject(PdfService);
  private readonly router = inject(Router);

  private readonly cropImage = viewChild<ElementRef<HTMLImageElement>>('cropImage');
  private readonly cropCanvas = viewChild<ElementRef<HTMLCanvasElement>>('cropCanvas');

  readonly processing = signal(false);
  readonly previewUrl = signal<string | null>(null);
  readonly originalUrl = signal<string | null>(null);
  readonly currentFilter = signal<FilterSettings>({ preset: 'auto', contrast: 50 });
  readonly mode = signal<EditorMode>('filter');
  readonly hasCorners = signal(false);
  readonly cropCorners = signal<{ x: number; y: number; screenX: number; screenY: number }[]>([]);

  // Rotate state
  readonly rotateAngle = signal(0);
  readonly dialTicks = Array.from({ length: 91 }, (_, i) => i - 45); // -45 to +45
  private dialDragging = false;
  private dialStartX = 0;
  private dialStartAngle = 0;

  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private filterRequestId = 0;
  private draggingIndex = -1;

  ngOnDestroy(): void {
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    const url = this.previewUrl();
    if (url) URL.revokeObjectURL(url);
    const oUrl = this.originalUrl();
    if (oUrl) URL.revokeObjectURL(oUrl);
  }

  async ngOnInit(): Promise<void> {
    const page = this.scan.pages().find((p) => p.id === this.id());
    if (!page) {
      this.router.navigate(['/']);
      return;
    }
    this.currentFilter.set({ ...page.filter });
    this.hasCorners.set(!!page.corners && page.corners.length === 4);
    this.previewUrl.set(URL.createObjectURL(page.processedImage));

    if (page.corners && page.corners.length === 4) {
      this.enterCropMode();
    } else {
      await this.autoDeskew();
      this.applyFilter();
    }
  }

  // --- Filter controls ---

  onPresetChange(preset: FilterPreset): void {
    this.currentFilter.update((f) => ({ ...f, preset }));
    this.applyFilter();
  }

  onContrastChange(event: Event): void {
    const value = +(event.target as HTMLInputElement).value;
    this.currentFilter.update((f) => ({ ...f, contrast: value }));
    this.applyFilterDebounced();
  }

  private applyFilterDebounced(): void {
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(() => this.applyFilter(), 150);
  }

  private async applyFilter(): Promise<void> {
    const page = this.scan.pages().find((p) => p.id === this.id());
    if (!page) return;

    // The worker can finish requests out of order (e.g. 'original' skips the OpenCV load),
    // so only the newest request may update the preview.
    const requestId = ++this.filterRequestId;
    this.processing.set(true);
    try {
      const processed = await this.imageProcessing.applyFilter(
        page.processedImage,
        this.currentFilter(),
      );
      if (requestId !== this.filterRequestId) return;
      if (this.previewUrl()) URL.revokeObjectURL(this.previewUrl()!);
      this.previewUrl.set(URL.createObjectURL(processed));
    } finally {
      if (requestId === this.filterRequestId) this.processing.set(false);
    }
  }

  // --- Auto deskew ---

  private async autoDeskew(): Promise<void> {
    const page = this.scan.pages().find((p) => p.id === this.id());
    if (!page) return;

    this.processing.set(true);
    try {
      const deskewed = await this.imageProcessing.deskew(page.processedImage);
      if (deskewed !== page.processedImage) {
        const thumbnail = await this.imageProcessing.createThumbnail(deskewed);
        this.scan.updatePage(this.id(), { processedImage: deskewed, thumbnail });
        if (this.previewUrl()) URL.revokeObjectURL(this.previewUrl()!);
        this.previewUrl.set(URL.createObjectURL(deskewed));
      }
    } finally {
      this.processing.set(false);
    }
  }

  // --- Crop mode ---

  enterCropMode(): void {
    const page = this.scan.pages().find((p) => p.id === this.id());
    if (!page?.corners) return;

    const oUrl = this.originalUrl();
    if (oUrl) URL.revokeObjectURL(oUrl);
    this.originalUrl.set(URL.createObjectURL(page.originalImage));
    this.cropCorners.set(page.corners.map((c) => ({ x: c.x, y: c.y, screenX: 0, screenY: 0 })));
    this.mode.set('crop');
  }

  onCropImageLoad(): void {
    this.updateScreenPositions();
    this.drawCropOverlay();
  }

  private updateScreenPositions(): void {
    const img = this.cropImage()?.nativeElement;
    if (!img) return;
    const w = img.clientWidth;
    const h = img.clientHeight;
    this.cropCorners.update((corners) =>
      corners.map((c) => ({ ...c, screenX: c.x * w, screenY: c.y * h })),
    );
  }

  onCornerDown(event: PointerEvent, index: number): void {
    event.preventDefault();
    this.draggingIndex = index;
    const target = event.target as HTMLElement;
    target.setPointerCapture(event.pointerId);

    const onMove = (e: PointerEvent) => {
      if (this.draggingIndex < 0) return;
      const img = this.cropImage()?.nativeElement;
      if (!img) return;

      const rect = img.getBoundingClientRect();
      const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));

      this.cropCorners.update((corners) => {
        const updated = [...corners];
        updated[this.draggingIndex] = {
          x,
          y,
          screenX: x * img.clientWidth,
          screenY: y * img.clientHeight,
        };
        return updated;
      });
      this.drawCropOverlay();
    };

    const onUp = () => {
      this.draggingIndex = -1;
      target.removeEventListener('pointermove', onMove);
      target.removeEventListener('pointerup', onUp);
    };

    target.addEventListener('pointermove', onMove);
    target.addEventListener('pointerup', onUp);
  }

  private drawCropOverlay(): void {
    const canvas = this.cropCanvas()?.nativeElement;
    const img = this.cropImage()?.nativeElement;
    if (!canvas || !img) return;

    canvas.width = img.clientWidth;
    canvas.height = img.clientHeight;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const corners = this.cropCorners();
    if (corners.length !== 4) return;

    const w = canvas.width;
    const h = canvas.height;

    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(w, 0);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.moveTo(corners[0].x * w, corners[0].y * h);
    for (let i = 3; i >= 0; i--) {
      ctx.lineTo(corners[i].x * w, corners[i].y * h);
    }
    ctx.closePath();
    ctx.fill('evenodd');

    ctx.strokeStyle = '#14b8a6';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(corners[0].x * w, corners[0].y * h);
    for (let i = 1; i < 4; i++) {
      ctx.lineTo(corners[i].x * w, corners[i].y * h);
    }
    ctx.closePath();
    ctx.stroke();
  }

  async applyCrop(): Promise<void> {
    const page = this.scan.pages().find((p) => p.id === this.id());
    if (!page) return;

    const newCorners: Point[] = this.cropCorners().map((c) => ({ x: c.x, y: c.y }));

    this.processing.set(true);
    this.mode.set('filter');

    try {
      await this.edgeDetection.load();
      const warped = await this.edgeDetection.warpPerspective(page.originalImage, newCorners);
      const deskewed = await this.imageProcessing.deskew(warped);
      const thumbnail = await this.imageProcessing.createThumbnail(deskewed);

      this.scan.updatePage(this.id(), {
        processedImage: deskewed,
        thumbnail,
        corners: newCorners,
      });

      if (this.previewUrl()) URL.revokeObjectURL(this.previewUrl()!);
      this.previewUrl.set(URL.createObjectURL(deskewed));
      this.applyFilter();
    } finally {
      this.processing.set(false);
      const oUrl = this.originalUrl();
      if (oUrl) URL.revokeObjectURL(oUrl);
      this.originalUrl.set(null);
    }
  }

  // --- Rotate mode ---

  enterRotateMode(): void {
    this.rotateAngle.set(0);
    this.mode.set('rotate');
  }

  quickRotate(deg: number): void {
    this.rotateAngle.update((a) => a + deg);
  }

  resetRotation(): void {
    this.rotateAngle.set(0);
  }

  onDialDown(event: PointerEvent): void {
    this.dialDragging = true;
    this.dialStartX = event.clientX;
    this.dialStartAngle = this.rotateAngle();
    (event.target as HTMLElement).setPointerCapture(event.pointerId);
  }

  onDialMove(event: PointerEvent): void {
    if (!this.dialDragging) return;
    const dx = event.clientX - this.dialStartX;
    // 3px per degree (matches tick spacing)
    const newAngle = this.dialStartAngle + dx / 3;
    this.rotateAngle.set(Math.round(newAngle * 10) / 10);
  }

  onDialUp(_event: PointerEvent): void {
    this.dialDragging = false;
  }

  cancelRotate(): void {
    this.mode.set('filter');
    this.applyFilter();
  }

  async applyRotation(): Promise<void> {
    const angle = this.rotateAngle();
    if (angle === 0) {
      this.mode.set('filter');
      return;
    }

    const page = this.scan.pages().find((p) => p.id === this.id());
    if (!page) return;

    this.processing.set(true);
    try {
      const rotated = await this.imageProcessing.rotateByAngle(page.processedImage, angle);
      const thumbnail = await this.imageProcessing.createThumbnail(rotated);

      this.scan.updatePage(this.id(), {
        processedImage: rotated,
        originalImage: rotated,
        thumbnail,
        corners: null,
      });
      this.hasCorners.set(false);

      if (this.previewUrl()) URL.revokeObjectURL(this.previewUrl()!);
      this.previewUrl.set(URL.createObjectURL(rotated));
      this.mode.set('filter');
      this.applyFilter();
    } finally {
      this.processing.set(false);
    }
  }

  // --- Done / Navigation ---

  async onDone(): Promise<void> {
    const page = this.scan.pages().find((p) => p.id === this.id());
    if (!page) return;

    if (this.previewUrl()) URL.revokeObjectURL(this.previewUrl()!);

    this.processing.set(true);
    const processed = await this.imageProcessing.applyFilter(
      page.processedImage,
      this.currentFilter(),
    );
    const thumbnail = await this.imageProcessing.createThumbnail(processed);
    this.processing.set(false);

    this.scan.updatePage(this.id(), {
      processedImage: processed,
      thumbnail,
      filter: { ...this.currentFilter() },
    });

    this.pdfService.invalidateCache();
    this.router.navigate(['/pages']);
  }

  retake(): void {
    this.scan.removePage(this.id());
    this.router.navigate(['/scan']);
  }
}
