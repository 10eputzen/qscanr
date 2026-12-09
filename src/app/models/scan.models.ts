export type FilterPreset = 'auto' | 'bw' | 'original' | 'bright';

export interface FilterSettings {
  preset: FilterPreset;
  contrast: number; // 0-100, default 50
}

export interface ScanPage {
  id: string;          // UUID
  originalImage: Blob;  // Raw captured image
  processedImage: Blob; // After filter/crop applied
  thumbnail: string;    // Object URL for display
  filter: FilterSettings;
  corners: Point[] | null; // Detected document corners (4 points)
}

export interface Point {
  x: number;
  y: number;
}

export const DEFAULT_FILTER: FilterSettings = {
  preset: 'auto',
  contrast: 50,
};

/** Tunable parameters for live edge detection and auto-capture */
export interface ScanConfig {
  /** Max width for detection downscaling */
  detectMaxWidth: number;
  /** Max corner drift per frame for stability (normalized) */
  stabilityThreshold: number;
  /** Consecutive stable frames needed for auto-capture */
  stableFramesRequired: number;
  /** Minimum ms between detection runs */
  detectionInterval: number;
  /** Lerp factor for corner smoothing (0-1) */
  cornerLerp: number;
  /** Consecutive frames without a document that are bridged before progress resets */
  maxMissedFrames: number;
}

export const SCAN_CONFIG: ScanConfig = {
  detectMaxWidth: 960,
  stabilityThreshold: 0.015,
  stableFramesRequired: 5,
  detectionInterval: 200,
  cornerLerp: 0.4,
  maxMissedFrames: 2,
};
