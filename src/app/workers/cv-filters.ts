/**
 * OpenCV-based image filters and deskew. Runs inside the scan worker.
 * `cv` is injected after OpenCV.js has been loaded lazily in the worker.
 */
import { FilterSettings } from '../models/scan.models';

let cv: any = null;

export function setCv(instance: any): void {
  cv = instance;
}

export function hasCv(): boolean {
  return !!cv?.Mat;
}

/** Applies a filter preset in place. Uses OpenCV when loaded, a plain JS fallback otherwise. */
export function applyFilterToImageData(imageData: ImageData, settings: FilterSettings): void {
  const data = imageData.data;
  const useCv = hasCv();
  switch (settings.preset) {
    case 'bw':
      if (useCv) {
        bwEnhanceCV(imageData);
      } else {
        grayscale(data);
        adjustContrast(data, 70);
      }
      break;
    case 'bright':
      if (useCv) {
        brightEnhanceCV(imageData);
      } else {
        adjustBrightness(data, 30);
        adjustContrast(data, settings.contrast);
      }
      break;
    case 'auto':
      if (useCv) {
        autoEnhanceCV(imageData);
      } else {
        autoEnhanceFallback(data);
      }
      break;
    case 'original':
      break;
  }
}

function grayscale(data: Uint8ClampedArray): void {
  for (let i = 0; i < data.length; i += 4) {
    const avg = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
    data[i] = data[i + 1] = data[i + 2] = avg;
  }
}

function adjustContrast(data: Uint8ClampedArray, contrast: number): void {
  const factor = (259 * (contrast * 2.55 + 255)) / (255 * (259 - contrast * 2.55));
  for (let i = 0; i < data.length; i += 4) {
    data[i] = clamp(factor * (data[i] - 128) + 128);
    data[i + 1] = clamp(factor * (data[i + 1] - 128) + 128);
    data[i + 2] = clamp(factor * (data[i + 2] - 128) + 128);
  }
}

function adjustBrightness(data: Uint8ClampedArray, brightness: number): void {
  const adjustment = brightness * 2.55;
  for (let i = 0; i < data.length; i += 4) {
    data[i] = clamp(data[i] + adjustment);
    data[i + 1] = clamp(data[i + 1] + adjustment);
    data[i + 2] = clamp(data[i + 2] + adjustment);
  }
}

/** Shared: grayscale + illumination normalization via background subtraction */
/**
 * Median denoise for camera photos. Small images (imports, screenshots) have text only a few
 * pixels thick, a 3x3 median would erase it, so they are copied unchanged.
 */
const DENOISE_MIN_SIDE = 1500;
function denoise(src: any, dst: any): void {
  if (Math.max(src.cols, src.rows) >= DENOISE_MIN_SIDE) {
    cv.medianBlur(src, dst, 3);
  } else {
    src.copyTo(dst);
  }
}

function normalizeIllumination(imageData: ImageData): { gray: any; normalized: any; src: any } {
  const src = cv.matFromImageData(imageData);
  const gray = new cv.Mat();
  cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY);

  const MAX_BG = 480;
  const scale = gray.cols > MAX_BG ? MAX_BG / gray.cols : 1;
  const smallW = Math.round(gray.cols * scale);
  const smallH = Math.round(gray.rows * scale);

  const small = new cv.Mat();
  if (scale < 1) {
    cv.resize(gray, small, new cv.Size(smallW, smallH), 0, 0, cv.INTER_AREA);
  } else {
    gray.copyTo(small);
  }

  const smallBg = new cv.Mat();
  cv.GaussianBlur(small, smallBg, new cv.Size(31, 31), 0);

  const bg = new cv.Mat();
  if (scale < 1) {
    cv.resize(smallBg, bg, new cv.Size(gray.cols, gray.rows), 0, 0, cv.INTER_LINEAR);
  } else {
    smallBg.copyTo(bg);
  }

  const normalized = new cv.Mat();
  cv.divide(gray, bg, normalized, 255.0);

  small.delete();
  smallBg.delete();
  bg.delete();
  return { gray, normalized, src };
}

/** Write grayscale Mat back into RGBA ImageData */
function writeGrayToImageData(mat: any, imageData: ImageData): void {
  const data = imageData.data;
  for (let i = 0; i < mat.rows * mat.cols; i++) {
    const v = mat.data[i];
    data[i * 4] = v;
    data[i * 4 + 1] = v;
    data[i * 4 + 2] = v;
  }
}

/** Auto: illumination norm + denoise + gentle CLAHE + subtle sharpen */
function autoEnhanceCV(imageData: ImageData): void {
  const { gray, normalized, src } = normalizeIllumination(imageData);

  // Denoise before CLAHE to avoid amplifying noise
  const denoised = new cv.Mat();
  denoise(normalized, denoised);

  // Gentle CLAHE — enough to improve readability without amplifying noise
  const clahe = new cv.CLAHE(2.0, new cv.Size(8, 8));
  const enhanced = new cv.Mat();
  clahe.apply(denoised, enhanced);
  clahe.delete();

  // Subtle unsharp mask for text edges
  const blurred = new cv.Mat();
  cv.GaussianBlur(enhanced, blurred, new cv.Size(3, 3), 0);
  const sharpened = new cv.Mat();
  cv.addWeighted(enhanced, 1.3, blurred, -0.3, 0, sharpened);

  writeGrayToImageData(sharpened, imageData);

  src.delete();
  gray.delete();
  normalized.delete();
  denoised.delete();
  enhanced.delete();
  blurred.delete();
  sharpened.delete();
}

/** B&W: illumination norm + adaptive threshold (clean black text on white) */
function bwEnhanceCV(imageData: ImageData): void {
  const { gray, normalized, src } = normalizeIllumination(imageData);

  // Slight denoise before thresholding
  const denoised = new cv.Mat();
  denoise(normalized, denoised);

  // Adaptive threshold — Gaussian method gives Sauvola-like results
  const binary = new cv.Mat();
  cv.adaptiveThreshold(
    denoised,
    binary,
    255,
    cv.ADAPTIVE_THRESH_GAUSSIAN_C,
    cv.THRESH_BINARY,
    31,
    10,
  );

  writeGrayToImageData(binary, imageData);

  src.delete();
  gray.delete();
  normalized.delete();
  denoised.delete();
  binary.delete();
}

/** Bright: illumination norm + brightness boost + light CLAHE */
function brightEnhanceCV(imageData: ImageData): void {
  const { gray, normalized, src } = normalizeIllumination(imageData);

  // Light CLAHE
  const clahe = new cv.CLAHE(2.0, new cv.Size(8, 8));
  const enhanced = new cv.Mat();
  clahe.apply(normalized, enhanced);
  clahe.delete();

  // Brighten: shift up by ~30 and slightly increase contrast
  const bright = new cv.Mat();
  enhanced.convertTo(bright, -1, 1.1, 30);

  writeGrayToImageData(bright, imageData);

  src.delete();
  gray.delete();
  normalized.delete();
  enhanced.delete();
  bright.delete();
}

/** Fallback when OpenCV isn't loaded — percentile-based levels stretch */
function autoEnhanceFallback(data: Uint8ClampedArray): void {
  const histogram = new Uint32Array(256);
  const pixelCount = data.length / 4;
  for (let i = 0; i < data.length; i += 4) {
    const lum = Math.round(data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114);
    histogram[lum]++;
  }

  const lowCut = pixelCount * 0.01;
  const highCut = pixelCount * 0.99;
  let cumulative = 0;
  let min = 0,
    max = 255;
  for (let i = 0; i < 256; i++) {
    cumulative += histogram[i];
    if (cumulative >= lowCut) {
      min = i;
      break;
    }
  }
  cumulative = 0;
  for (let i = 255; i >= 0; i--) {
    cumulative += histogram[i];
    if (cumulative >= pixelCount - highCut) {
      max = i;
      break;
    }
  }

  const range = max - min || 1;
  const scale = 255 / range;
  for (let i = 0; i < data.length; i += 4) {
    data[i] = clamp((data[i] - min) * scale);
    data[i + 1] = clamp((data[i + 1] - min) * scale);
    data[i + 2] = clamp((data[i + 2] - min) * scale);
  }
}

function clamp(value: number): number {
  return Math.max(0, Math.min(255, value));
}

/**
 * Estimates the dominant text-line angle (Hough) and rotates the image to straighten it.
 * Returns null when no correction is needed.
 */
export function deskewImageData(imageData: ImageData): ImageData | null {
  if (!hasCv()) return null;

  const src = cv.matFromImageData(imageData);
  const gray = new cv.Mat();
  cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY);

  const edges = new cv.Mat();
  cv.Canny(gray, edges, 50, 150);

  const lines = new cv.Mat();
  cv.HoughLinesP(edges, lines, 1, Math.PI / 180, 80, 60, 10);

  const angles: number[] = [];
  for (let i = 0; i < lines.rows; i++) {
    const x1 = lines.data32S[i * 4];
    const y1 = lines.data32S[i * 4 + 1];
    const x2 = lines.data32S[i * 4 + 2];
    const y2 = lines.data32S[i * 4 + 3];
    const angle = Math.atan2(y2 - y1, x2 - x1) * (180 / Math.PI);
    // Only consider near-horizontal lines (±30°)
    if (Math.abs(angle) < 30) {
      angles.push(angle);
    }
  }

  gray.delete();
  edges.delete();
  lines.delete();

  if (angles.length === 0) {
    src.delete();
    return null;
  }

  angles.sort((a, b) => a - b);
  const medianAngle = angles[Math.floor(angles.length / 2)];

  if (Math.abs(medianAngle) < 0.3) {
    src.delete();
    return null;
  }

  const center = new cv.Point(src.cols / 2, src.rows / 2);
  const rotMat = cv.getRotationMatrix2D(center, medianAngle, 1.0);
  const rotated = new cv.Mat();
  cv.warpAffine(
    src,
    rotated,
    rotMat,
    new cv.Size(src.cols, src.rows),
    cv.INTER_LINEAR,
    cv.BORDER_REPLICATE,
    new cv.Scalar(),
  );

  const result = new ImageData(new Uint8ClampedArray(rotated.data), rotated.cols, rotated.rows);

  src.delete();
  rotMat.delete();
  rotated.delete();

  return result;
}
