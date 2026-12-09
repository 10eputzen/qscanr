import { Injectable, inject, signal } from '@angular/core';
import { Point, ScanConfig, SCAN_CONFIG } from '../models/scan.models';
import { ScanWorkerService } from './scan-worker.service';

/**
 * Document detection and perspective correction. The work happens in the scan worker
 * (scanic, Rust/WASM); this service only grabs frames and passes them over.
 */
@Injectable({ providedIn: 'root' })
export class EdgeDetectionService {
  private readonly worker = inject(ScanWorkerService);

  readonly ready = signal(false);
  readonly loading = signal(false);
  private loadPromise: Promise<void> | null = null;

  private static readonly DEFAULT_CONFIG = SCAN_CONFIG;

  load(): Promise<void> {
    if (this.ready()) return Promise.resolve();
    this.loadPromise ??= (async () => {
      this.loading.set(true);
      try {
        await this.worker.call<boolean>({ type: 'init' });
        this.ready.set(true);
      } catch (e) {
        this.loadPromise = null;
        throw new Error('Failed to load the document detector');
      } finally {
        this.loading.set(false);
      }
    })();
    return this.loadPromise;
  }

  /** Detects the document in the current video frame. Corners are normalized (0-1), order TL, TR, BR, BL. */
  async detectEdges(videoElement: HTMLVideoElement, config?: ScanConfig): Promise<Point[] | null> {
    if (!this.ready()) return null;
    const cfg = config ?? EdgeDetectionService.DEFAULT_CONFIG;
    const vw = videoElement.videoWidth;
    const vh = videoElement.videoHeight;
    if (!vw || !vh) return null;

    const scale = vw > cfg.detectMaxWidth ? cfg.detectMaxWidth / vw : 1;
    const bitmap = await createImageBitmap(videoElement, {
      resizeWidth: Math.round(vw * scale),
      resizeHeight: Math.round(vh * scale),
      resizeQuality: 'low',
    });
    return this.worker.call<Point[] | null>({ type: 'detect', bitmap }, [bitmap]);
  }

  /**
   * Corners for an imported photo. Falls back to the whole image (not an inset) when no
   * document is found, so nothing at the edge is cut off.
   */
  async detectInImage(blob: Blob): Promise<{ corners: Point[]; found: boolean }> {
    const full: Point[] = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 1 },
    ];
    const none = { corners: full, found: false };
    try {
      await this.load();
      const src = await createImageBitmap(blob);
      const scale = Math.min(1, EdgeDetectionService.DEFAULT_CONFIG.detectMaxWidth / src.width);
      const bitmap = await createImageBitmap(blob, {
        resizeWidth: Math.round(src.width * scale),
        resizeHeight: Math.round(src.height * scale),
        resizeQuality: 'medium',
      });
      src.close();
      const corners = await this.worker.call<Point[] | null>({ type: 'detect', bitmap }, [bitmap]);
      return corners ? { corners, found: true } : none;
    } catch {
      return none;
    }
  }

  async warpPerspective(imageBlob: Blob, corners: Point[]): Promise<Blob> {
    await this.load();
    return this.worker.call<Blob>({ type: 'warp', blob: imageBlob, corners });
  }
}
