import type { FilterSettings, Point } from '../models/scan.models';

type WithId<T> = T & { id: number };

export type WorkerRequest = WithId<
  | { type: 'init' }
  | { type: 'detect'; bitmap: ImageBitmap }
  | { type: 'warp'; blob: Blob; corners: Point[] }
  | { type: 'filter'; blob: Blob; settings: FilterSettings }
  | { type: 'deskew'; blob: Blob }
  | { type: 'preload-cv' }
>;

export type WorkerResponse =
  { id: number; ok: true; result: unknown } | { id: number; ok: false; error: string };
