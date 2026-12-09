import { Injectable, inject } from '@angular/core';
import { FilterSettings } from '../models/scan.models';
import { ScanWorkerService } from './scan-worker.service';

@Injectable({ providedIn: 'root' })
export class ImageProcessingService {
  private readonly worker = inject(ScanWorkerService);

  /** Filters run in the worker. OpenCV is fetched there on first use. */
  applyFilter(imageBlob: Blob, settings: FilterSettings): Promise<Blob> {
    // 'original' means untouched: no decode, no JPEG re-encode.
    if (settings.preset === 'original') return Promise.resolve(imageBlob);
    return this.worker.call<Blob>({ type: 'filter', blob: imageBlob, settings });
  }

  /** Straightens slightly rotated text. Returns the input if no correction is needed. */
  async deskew(imageBlob: Blob): Promise<Blob> {
    const result = await this.worker.call<Blob | null>({ type: 'deskew', blob: imageBlob });
    return result ?? imageBlob;
  }

  /** Starts loading OpenCV in the worker so the first filter does not wait for it. */
  preloadFilters(): void {
    this.worker.call<boolean>({ type: 'preload-cv' }).catch(() => {});
  }

  async rotateByAngle(imageBlob: Blob, degrees: number): Promise<Blob> {
    if (degrees === 0) return imageBlob;
    const bitmap = await createImageBitmap(imageBlob);
    const rad = (degrees * Math.PI) / 180;
    const cos = Math.abs(Math.cos(rad));
    const sin = Math.abs(Math.sin(rad));
    const newW = Math.round(bitmap.width * cos + bitmap.height * sin);
    const newH = Math.round(bitmap.width * sin + bitmap.height * cos);
    const canvas = new OffscreenCanvas(newW, newH);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, newW, newH);
    ctx.translate(newW / 2, newH / 2);
    ctx.rotate(rad);
    ctx.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2);
    bitmap.close();
    return canvas.convertToBlob({ type: 'image/jpeg', quality: 0.92 });
  }

  async rotate90(imageBlob: Blob): Promise<Blob> {
    const bitmap = await createImageBitmap(imageBlob);
    const canvas = new OffscreenCanvas(bitmap.height, bitmap.width);
    const ctx = canvas.getContext('2d')!;
    ctx.translate(bitmap.height, 0);
    ctx.rotate(Math.PI / 2);
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    return canvas.convertToBlob({ type: 'image/jpeg', quality: 0.92 });
  }

  async createThumbnail(imageBlob: Blob, maxSize = 600): Promise<string> {
    const bitmap = await createImageBitmap(imageBlob);
    const scale = maxSize / Math.max(bitmap.width, bitmap.height);
    const w = Math.round(bitmap.width * scale);
    const h = Math.round(bitmap.height * scale);
    const canvas = new OffscreenCanvas(w, h);
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(bitmap, 0, 0, w, h);
    bitmap.close();
    const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.85 });
    return URL.createObjectURL(blob);
  }
}
