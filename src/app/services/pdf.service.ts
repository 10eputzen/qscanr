import { Injectable, inject, signal } from '@angular/core';
import { PDFDocument } from 'pdf-lib';
import { ScanService } from './scan.service';

export type PdfQuality = 'small' | 'medium' | 'high';

interface QualityConfig {
  maxWidth: number;
  jpegQuality: number;
}

const QUALITY_CONFIGS: Record<PdfQuality, QualityConfig> = {
  small: { maxWidth: 1240, jpegQuality: 0.6 }, // ~150 DPI A4
  medium: { maxWidth: 1754, jpegQuality: 0.75 }, // ~210 DPI A4
  high: { maxWidth: 2480, jpegQuality: 0.92 }, // ~300 DPI A4
};

@Injectable({ providedIn: 'root' })
export class PdfService {
  private readonly scanService = inject(ScanService);
  private cachedBlob: Blob | null = null;
  private cachedPageCount = 0;
  private cachedQuality: PdfQuality | null = null;

  readonly generating = signal(false);

  async generatePdf(
    filename = 'Dokument.pdf',
    quality: PdfQuality = 'medium',
  ): Promise<{ blob: Blob; filename: string; size: number }> {
    const pages = this.scanService.pages();
    if (pages.length === 0) throw new Error('No pages to export');

    if (
      this.cachedBlob &&
      this.cachedPageCount === pages.length &&
      this.cachedQuality === quality
    ) {
      return { blob: this.cachedBlob, filename, size: this.cachedBlob.size };
    }

    this.generating.set(true);
    try {
      const config = QUALITY_CONFIGS[quality];
      const pdfDoc = await PDFDocument.create();

      for (const page of pages) {
        const embedded = await this.prepareImage(page.processedImage, config);
        const image = embedded.png
          ? await pdfDoc.embedPng(embedded.bytes)
          : await pdfDoc.embedJpg(embedded.bytes);

        const aspectRatio = image.width / image.height;
        let pageWidth = 595;
        let pageHeight = pageWidth / aspectRatio;
        if (pageHeight > 842) {
          pageHeight = 842;
          pageWidth = pageHeight * aspectRatio;
        }

        const pdfPage = pdfDoc.addPage([pageWidth, pageHeight]);
        pdfPage.drawImage(image, {
          x: 0,
          y: 0,
          width: pageWidth,
          height: pageHeight,
        });
      }

      const pdfBytes = await pdfDoc.save();
      const blob = new Blob([new Uint8Array(pdfBytes)], { type: 'application/pdf' });

      this.cachedBlob = blob;
      this.cachedPageCount = pages.length;
      this.cachedQuality = quality;

      return { blob, filename, size: blob.size };
    } finally {
      this.generating.set(false);
    }
  }

  private async prepareImage(
    imageBlob: Blob,
    config: QualityConfig,
  ): Promise<{ bytes: Uint8Array; png: boolean }> {
    const bitmap = await createImageBitmap(imageBlob);
    const { width, height } = bitmap;

    if (
      width <= config.maxWidth &&
      (imageBlob.type === 'image/jpeg' || imageBlob.type === 'image/png')
    ) {
      // Small enough and already in a PDF-friendly format: embed untouched, no quality loss
      bitmap.close();
      return {
        bytes: new Uint8Array(await imageBlob.arrayBuffer()),
        png: imageBlob.type === 'image/png',
      };
    }
    return { bytes: await this.compressImage(imageBlob, bitmap, config), png: false };
  }

  private async compressImage(
    _imageBlob: Blob,
    bitmap: ImageBitmap,
    config: QualityConfig,
  ): Promise<Uint8Array> {
    const { width, height } = bitmap;

    if (width <= config.maxWidth) {
      // Small, but not JPEG/PNG: re-encode at target quality
      const canvas = new OffscreenCanvas(width, height);
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(bitmap, 0, 0);
      bitmap.close();
      const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: config.jpegQuality });
      return new Uint8Array(await blob.arrayBuffer());
    }

    const scale = config.maxWidth / width;
    const newW = Math.round(width * scale);
    const newH = Math.round(height * scale);
    const canvas = new OffscreenCanvas(newW, newH);
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(bitmap, 0, 0, newW, newH);
    bitmap.close();
    const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: config.jpegQuality });
    return new Uint8Array(await blob.arrayBuffer());
  }

  invalidateCache(): void {
    this.cachedBlob = null;
    this.cachedPageCount = 0;
    this.cachedQuality = null;
  }
}
