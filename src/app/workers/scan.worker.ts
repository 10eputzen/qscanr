/// <reference lib="webworker" />
/**
 * All heavy image work runs here, off the UI thread:
 * - document detection and perspective warp via scanic (Rust/WASM, small)
 * - filters and deskew via OpenCV.js, which is only fetched when first needed
 */
import { Scanner } from 'scanic';
import type { CornerPoints } from 'scanic';
import { applyFilterToImageData, deskewImageData, setCv } from './cv-filters';
import type { WorkerRequest, WorkerResponse } from './scan-worker.protocol';

const scanner = new Scanner();
let scannerReady: Promise<void> | null = null;
let cvReady: Promise<void> | null = null;
let cvFailed = false;

const MIN_DETECTION_CONFIDENCE = 0.5;
const CV_INIT_TIMEOUT_MS = 60_000;

function initScanner(): Promise<void> {
  scannerReady ??= scanner.initialize().catch((e) => {
    scannerReady = null; // allow a retry on the next call
    throw e;
  });
  return scannerReady;
}

/** Loads OpenCV.js into the worker. Module workers have no importScripts, so evaluate the UMD build. */
function initCv(): Promise<void> {
  if (cvFailed) return Promise.resolve();
  cvReady ??= (async () => {
    try {
      const response = await fetch('/opencv/opencv.js');
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const code = await response.text();
      const mod: { exports: any } = { exports: {} };
      new Function('module', 'exports', code).call(self, mod, mod.exports);
      let cv = mod.exports;
      if (cv instanceof Promise) {
        cv = await cv;
      } else if (!cv.Mat && !cv.calledRun) {
        await new Promise<void>((resolve, reject) => {
          cv.onRuntimeInitialized = () => resolve();
          setTimeout(() => reject(new Error('OpenCV init timeout')), CV_INIT_TIMEOUT_MS);
        });
      }
      setCv(cv);
    } catch {
      // Filters fall back to plain JavaScript, deskew is skipped. Do not retry the 11 MB load.
      cvFailed = true;
    }
  })();
  return cvReady;
}

async function blobToImageData(blob: Blob): Promise<ImageData> {
  const bitmap = await createImageBitmap(blob);
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

function imageDataToBlob(imageData: ImageData, quality: number): Promise<Blob> {
  const canvas = new OffscreenCanvas(imageData.width, imageData.height);
  canvas.getContext('2d')!.putImageData(imageData, 0, 0);
  return canvas.convertToBlob({ type: 'image/jpeg', quality });
}

/** Normalized [TL, TR, BR, BL] points for the given pixel corners. */
function normalizeCorners(c: CornerPoints, w: number, h: number) {
  const clamp = (v: number) => Math.max(0, Math.min(1, v));
  return [c.topLeft, c.topRight, c.bottomRight, c.bottomLeft].map((p) => ({
    x: clamp(p.x / w),
    y: clamp(p.y / h),
  }));
}

type Pt = { x: number; y: number };

/** Integer crop rectangle if the four corners form an axis-aligned rectangle (within 1.5 px). */
function axisAlignedRect(tl: Pt, tr: Pt, br: Pt, bl: Pt) {
  const tol = 1.5;
  const aligned =
    Math.abs(tl.y - tr.y) <= tol &&
    Math.abs(bl.y - br.y) <= tol &&
    Math.abs(tl.x - bl.x) <= tol &&
    Math.abs(tr.x - br.x) <= tol;
  if (!aligned) return null;
  const x = Math.round((tl.x + bl.x) / 2);
  const y = Math.round((tl.y + tr.y) / 2);
  const w = Math.round((tr.x + br.x) / 2) - x;
  const h = Math.round((bl.y + br.y) / 2) - y;
  return w > 0 && h > 0 ? { x, y, w, h } : null;
}

async function handle(req: WorkerRequest): Promise<{ result: unknown; transfer?: Transferable[] }> {
  switch (req.type) {
    case 'init': {
      await initScanner();
      return { result: true };
    }

    case 'detect': {
      const { bitmap } = req;
      const w = bitmap.width;
      const h = bitmap.height;
      try {
        await initScanner();
        // Without a confidence floor scanic reports any quad it finds, e.g. a table edge.
        const res = await scanner.scan(bitmap, {
          mode: 'detect',
          minDetectionConfidence: MIN_DETECTION_CONFIDENCE,
        });
        const corners = res.success && res.corners ? normalizeCorners(res.corners, w, h) : null;
        return { result: corners };
      } finally {
        bitmap.close();
      }
    }

    case 'warp': {
      await initScanner();
      const imageData = await blobToImageData(req.blob);
      const [tl, tr, br, bl] = req.corners.map((p) => ({
        x: p.x * imageData.width,
        y: p.y * imageData.height,
      }));
      // An axis-aligned rectangle needs no perspective warp. Cropping keeps every source
      // pixel instead of resampling the image (matters for small imports).
      const rect = axisAlignedRect(tl, tr, br, bl);
      if (rect) {
        if (rect.x === 0 && rect.y === 0 && rect.w === imageData.width && rect.h === imageData.height) {
          return { result: req.blob };
        }
        const canvas = new OffscreenCanvas(rect.w, rect.h);
        const ctx = canvas.getContext('2d')!;
        ctx.putImageData(imageData, -rect.x, -rect.y);
        return { result: await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.95 }) };
      }
      const res = await scanner.extract(
        imageData,
        { topLeft: tl, topRight: tr, bottomRight: br, bottomLeft: bl },
        { output: 'imagedata' },
      );
      const out = res.output as ImageData | null;
      if (!res.success || !out) throw new Error(res.message || 'Warp failed');
      return { result: await imageDataToBlob(out, 0.95) };
    }

    case 'filter': {
      if (req.settings.preset === 'original') {
        return { result: await imageDataToBlob(await blobToImageData(req.blob), 0.92) };
      }
      await initCv();
      const imageData = await blobToImageData(req.blob);
      applyFilterToImageData(imageData, req.settings);
      return { result: await imageDataToBlob(imageData, 0.92) };
    }

    case 'deskew': {
      await initCv();
      const imageData = await blobToImageData(req.blob);
      const rotated = deskewImageData(imageData);
      return { result: rotated ? await imageDataToBlob(rotated, 0.92) : null };
    }

    case 'preload-cv': {
      await initCv();
      return { result: true };
    }
  }
}

addEventListener('message', async (event: MessageEvent<WorkerRequest>) => {
  const req = event.data;
  try {
    const { result } = await handle(req);
    postMessage({ id: req.id, ok: true, result } satisfies WorkerResponse);
  } catch (e) {
    postMessage({
      id: req.id,
      ok: false,
      error: e instanceof Error ? e.message : String(e),
    } satisfies WorkerResponse);
  }
});
