import { IconComponent } from '../../components/icon/icon.component';
import {
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  inject,
  signal,
  viewChild,
  ChangeDetectionStrategy,
} from '@angular/core';
import { Router } from '@angular/router';
import { CameraService } from '../../services/camera.service';
import { EdgeDetectionService } from '../../services/edge-detection.service';
import { ImageProcessingService } from '../../services/image-processing.service';
import { ScanService } from '../../services/scan.service';
import { DEFAULT_FILTER, Point, SCAN_CONFIG } from '../../models/scan.models';

@Component({
  selector: 'app-camera',
  imports: [IconComponent],
  template: `
    <div class="h-full w-full bg-black flex flex-col">
      <!-- Top Bar -->
      <div class="flex items-center justify-between px-4 py-2 bg-black z-10">
        <button
          class="w-10 h-10 flex items-center justify-center text-lg"
          [class.text-highlight]="camera.flashOn()"
          [class.text-dim]="!camera.flashOn()"
          [class.opacity-30]="!camera.flashSupported()"
          [disabled]="!camera.flashSupported()"
          (click)="camera.toggleFlash()"
        >
          <app-icon name="zap" [size]="22" />
        </button>
        <div class="text-xs text-center">
          @if (edgeDetection.loading()) {
            <span class="text-text-muted">Laden...</span>
          } @else if (capturing()) {
            <span class="text-highlight font-medium">Erfasst!</span>
          } @else if (stabilityProgress() > 0) {
            <span class="text-accent">Stillhalten...</span>
          }
          @if (debugInfo()) {
            <div class="text-[10px] text-text-dim">{{ debugInfo() }}</div>
          }
        </div>
        <button
          class="w-10 h-10 flex items-center justify-center text-text-dim text-sm"
          (click)="close()"
        >
          <app-icon name="x" [size]="22" />
        </button>
      </div>

      <!-- Camera Viewfinder -->
      <div class="flex-1 relative overflow-hidden">
        <video #videoEl class="h-full w-full object-cover" autoplay playsinline muted></video>
        <canvas #overlayEl class="absolute inset-0 h-full w-full pointer-events-none"></canvas>

        @if (camera.error()) {
          <div class="absolute inset-0 flex items-center justify-center bg-bg/90 p-8">
            <p class="text-text-muted text-center">{{ camera.error() }}</p>
          </div>
        }
      </div>

      <!-- Thumbnail Strip + Shutter Area -->
      <div class="bg-black">
        @if (scan.pageCount() > 0) {
          <div class="flex items-center gap-2 px-3 py-2 overflow-x-auto" (click)="goToPages()">
            @for (page of scan.pages(); track page.id) {
              <img
                [src]="page.thumbnail"
                class="w-10 h-10 rounded object-cover border border-surface flex-shrink-0"
              />
            }
          </div>
        }
        <div class="flex items-center justify-center py-4">
          <button
            class="relative w-[68px] h-[68px] rounded-full border-[3px] border-accent
                         flex items-center justify-center active:scale-90 transition-transform"
            (click)="manualCapture()"
          >
            <div
              class="w-[52px] h-[52px] rounded-full bg-accent active:bg-highlight transition-colors"
            ></div>
            @if (scan.pageCount() > 0) {
              <span
                class="absolute -top-1 -right-1 w-6 h-6 rounded-full bg-accent text-black
                           text-xs font-bold flex items-center justify-center"
              >
                {{ scan.pageCount() }}
              </span>
            }
          </button>
        </div>
      </div>

      <!-- Bottom Tab Bar -->
      <div class="flex items-center justify-around pb-6 pt-2 bg-black border-t border-surface">
        <button class="flex flex-col items-center gap-1 px-6 py-1" (click)="pickPhoto()">
          <app-icon name="image" [size]="24" class="text-text-muted" />
          <span class="text-[11px] text-text-muted">Fotos</span>
        </button>

        <button class="flex flex-col items-center gap-1 px-6 py-1">
          <app-icon name="camera" [size]="24" class="text-accent" />
          <span class="text-[11px] text-accent font-medium">Scannen</span>
        </button>

        <button
          class="flex flex-col items-center gap-1 px-6 py-1"
          (click)="goToPages()"
          [class.opacity-40]="scan.pageCount() === 0"
        >
          <app-icon name="files" [size]="24" class="text-text-muted" />
          <span class="text-[11px] text-text-muted">Dateien</span>
        </button>
      </div>

      <input
        #fileInput
        type="file"
        accept="image/*"
        class="hidden"
        (change)="onFilePicked($event)"
      />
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
export class CameraPage implements OnInit, OnDestroy {
  readonly camera = inject(CameraService);
  readonly edgeDetection = inject(EdgeDetectionService);
  private readonly imageProcessing = inject(ImageProcessingService);
  readonly scan = inject(ScanService);
  private readonly router = inject(Router);

  private readonly videoEl = viewChild<ElementRef<HTMLVideoElement>>('videoEl');
  private readonly overlayEl = viewChild<ElementRef<HTMLCanvasElement>>('overlayEl');
  private readonly fileInput = viewChild<ElementRef<HTMLInputElement>>('fileInput');

  readonly capturing = signal(false);
  readonly stabilityProgress = signal(0);

  private readonly activeConfig = SCAN_CONFIG;

  private detectionRaf: number | null = null;
  private lastDetectionTime = 0;
  private lastCorners: Point[] | null = null;
  private displayCorners: Point[] | null = null;
  private stableFrames = 0;
  private isCapturing = false;
  private warmupFrames = 3;
  private detecting = false;
  private missedFrames = 0;
  private prevSmoothed: Point[] | null = null;
  private readonly debugEnabled = new URLSearchParams(location.search).has('debug');
  readonly debugInfo = signal('');
  private destroyed = false;
  private preloadTimer: ReturnType<typeof setTimeout> | null = null;

  async ngOnInit(): Promise<void> {
    // Wait one tick for viewChild to resolve
    await new Promise((r) => setTimeout(r, 0));

    const video = this.videoEl()?.nativeElement;
    if (!video) return;

    await this.camera.start(video);
    this.edgeDetection
      .load()
      .then(() => {
        if (this.destroyed) return;
        // OpenCV (filters, deskew) is only needed once a page is captured. Fetch it in the
        // worker while the user lines up the document.
        this.preloadTimer = setTimeout(() => this.imageProcessing.preloadFilters(), 3000);
      })
      .catch(() => {});

    this.startDetectionLoop();
  }

  close(): void {
    this.stopDetection();
    this.camera.stop();
    this.router.navigate(['/']);
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.stopDetection();
    this.camera.stop();
  }

  async manualCapture(): Promise<void> {
    if (this.isCapturing) return;
    this.isCapturing = true;
    this.capturing.set(true);

    try {
      const imageBlob = await this.camera.capture();
      if (!imageBlob) return;

      const corners = this.lastCorners;
      let processedBlob = imageBlob;

      if (corners && this.edgeDetection.ready()) {
        try {
          processedBlob = await this.edgeDetection.warpPerspective(imageBlob, corners);
        } catch {
          // Fall back to uncropped
        }
      }

      const thumbnail = await this.imageProcessing.createThumbnail(processedBlob);
      const id = this.scan.addPage(imageBlob, processedBlob, thumbnail, corners);
      this.router.navigate(['/edit', id]);
    } finally {
      this.isCapturing = false;
      this.capturing.set(false);
      this.resetStability();
    }
  }

  pickPhoto(): void {
    this.isCapturing = true;
    this.resetStability();
    this.drawOverlay(null);
    this.fileInput()?.nativeElement.click();
  }

  async onFilePicked(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) {
      this.isCapturing = false;
      return;
    }
    input.value = '';

    const imageBlob = file as Blob;
    const thumbnail = await this.imageProcessing.createThumbnail(imageBlob);
    const { corners, found } = await this.edgeDetection.detectInImage(imageBlob);
    // No document found: keep the image as it is. Filters re-encode and would only cost quality.
    const id = this.scan.addPage(
      imageBlob,
      imageBlob,
      thumbnail,
      corners,
      found ? undefined : { ...DEFAULT_FILTER, preset: 'original' },
    );
    this.router.navigate(['/edit', id]);
  }

  goToPages(): void {
    if (this.scan.pageCount() > 0) {
      this.router.navigate(['/pages']);
    }
  }

  private startDetectionLoop(): void {
    const cfg = this.activeConfig;
    const detectionLoop = async (now: number) => {
      this.detectionRaf = requestAnimationFrame(detectionLoop);
      if (now - this.lastDetectionTime < cfg.detectionInterval) return;
      // One frame in flight at a time: the worker is the bottleneck, not the timer.
      if (this.detecting) return;
      this.lastDetectionTime = now;

      if (this.isCapturing) return;
      if (!this.edgeDetection.ready() || !this.camera.active()) return;

      // Skip first frames to let camera produce stable output
      if (this.warmupFrames > 0) {
        this.warmupFrames--;
        return;
      }

      const video = this.videoEl()?.nativeElement;
      if (!video) return;

      this.detecting = true;
      let corners: Point[] | null = null;
      const t0 = performance.now();
      try {
        corners = await this.edgeDetection.detectEdges(video, cfg);
      } catch {
        corners = null;
      } finally {
        this.detecting = false;
      }
      const detectMs = performance.now() - t0;
      // The page may have been left, or a capture started, while the worker was busy.
      if (this.detectionRaf === null || this.isCapturing || !this.camera.active()) return;

      if (!corners) {
        // Real camera frames drop out now and then (focus, exposure). Bridge a short gap
        // instead of starting the stability count from zero.
        if (this.displayCorners && ++this.missedFrames <= cfg.maxMissedFrames) return;
        this.missedFrames = 0;
        this.displayCorners = null;
        this.drawOverlay(null);
        this.resetStability();
        this.setDebug(detectMs, null);
        return;
      }
      this.missedFrames = 0;

      // Smooth displayed corners (lerp) to avoid jitter
      if (this.displayCorners) {
        const t = cfg.cornerLerp;
        this.displayCorners = this.displayCorners.map((d, i) => ({
          x: d.x + (corners[i].x - d.x) * t,
          y: d.y + (corners[i].y - d.y) * t,
        }));
      } else {
        this.displayCorners = corners.map((c) => ({ ...c }));
      }
      this.drawOverlay(this.displayCorners);

      // Judge stability on the smoothed corners, raw detections jitter by a few pixels.
      const smoothed = this.displayCorners;
      const drift = this.prevSmoothed ? this.maxDrift(this.prevSmoothed, smoothed) : null;
      this.prevSmoothed = smoothed;
      this.setDebug(detectMs, drift);

      if (drift !== null && drift <= cfg.stabilityThreshold) {
        this.stableFrames++;
        this.stabilityProgress.set(this.stableFrames / cfg.stableFramesRequired);

        if (this.stableFrames >= cfg.stableFramesRequired) {
          this.captureAndProcess(corners);
        }
      } else {
        this.stableFrames = 1;
        this.stabilityProgress.set(1 / cfg.stableFramesRequired);
      }

      this.lastCorners = corners;
    };
    this.detectionRaf = requestAnimationFrame(detectionLoop);
  }

  private async captureAndProcess(corners: Point[]): Promise<void> {
    if (this.isCapturing) return;
    this.isCapturing = true;
    this.capturing.set(true);

    try {
      const imageBlob = await this.camera.capture();
      if (!imageBlob) return;

      let processedBlob = imageBlob;
      if (this.edgeDetection.ready()) {
        try {
          processedBlob = await this.edgeDetection.warpPerspective(imageBlob, corners);
        } catch {
          // Fall back to uncropped
        }
      }

      const thumbnail = await this.imageProcessing.createThumbnail(processedBlob);
      const id = this.scan.addPage(imageBlob, processedBlob, thumbnail, corners);
      this.router.navigate(['/edit', id]);
    } finally {
      this.isCapturing = false;
      this.capturing.set(false);
      this.resetStability();
    }
  }

  private stopDetection(): void {
    if (this.preloadTimer) {
      clearTimeout(this.preloadTimer);
      this.preloadTimer = null;
    }
    if (this.detectionRaf) {
      cancelAnimationFrame(this.detectionRaf);
      this.detectionRaf = null;
    }
    this.resetStability();
  }

  private maxDrift(prev: Point[], curr: Point[]): number {
    let max = 0;
    for (let i = 0; i < 4; i++) {
      max = Math.max(max, Math.abs(prev[i].x - curr[i].x), Math.abs(prev[i].y - curr[i].y));
    }
    return max;
  }

  /** Shown with `?debug` in the address: detection time and corner drift per frame. */
  private setDebug(ms: number, drift: number | null): void {
    if (!this.debugEnabled) return;
    this.debugInfo.set(
      `${Math.round(ms)} ms, drift ${drift === null ? '-' : (drift * 100).toFixed(2)}% (max ${(this.activeConfig.stabilityThreshold * 100).toFixed(1)}%), stable ${this.stableFrames}`,
    );
  }

  private resetStability(): void {
    this.stableFrames = 0;
    this.prevSmoothed = null;
    this.lastCorners = null;
    this.displayCorners = null;
    this.stabilityProgress.set(0);
  }

  private drawOverlay(corners: Point[] | null): void {
    const canvas = this.overlayEl()?.nativeElement;
    const video = this.videoEl()?.nativeElement;
    if (!canvas || !video) return;
    canvas.width = video.clientWidth || canvas.parentElement?.clientWidth || 0;
    canvas.height = video.clientHeight || canvas.parentElement?.clientHeight || 0;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (!corners) return;

    const w = canvas.width;
    const h = canvas.height;
    const cfg = this.activeConfig;
    const progress = this.stableFrames / cfg.stableFramesRequired;

    // Dim everything OUTSIDE the document (cut-out approach)
    const dimAlpha = 0.35 + progress * 0.15;
    ctx.fillStyle = `rgba(0, 0, 0, ${dimAlpha})`;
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

    // Edge outline
    ctx.strokeStyle = progress >= 1 ? '#5eead4' : `rgba(94, 234, 212, ${0.4 + progress * 0.6})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(corners[0].x * w, corners[0].y * h);
    for (let i = 1; i < 4; i++) {
      ctx.lineTo(corners[i].x * w, corners[i].y * h);
    }
    ctx.closePath();
    ctx.stroke();

    // Corner markers
    const markerSize = 28;
    ctx.strokeStyle = progress >= 1 ? '#5eead4' : `rgba(94, 234, 212, ${0.5 + progress * 0.5})`;
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';

    const centerX = (corners.reduce((s, c) => s + c.x, 0) / 4) * w;
    const centerY = (corners.reduce((s, c) => s + c.y, 0) / 4) * h;

    for (const corner of corners) {
      const cx = corner.x * w;
      const cy = corner.y * h;
      const dx = Math.sign(centerX - cx);
      const dy = Math.sign(centerY - cy);

      ctx.beginPath();
      ctx.moveTo(cx + dx * markerSize, cy);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx, cy + dy * markerSize);
      ctx.stroke();
    }
  }
}
