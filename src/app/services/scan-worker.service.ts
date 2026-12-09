import { Injectable } from '@angular/core';
import type { WorkerRequest, WorkerResponse } from '../workers/scan-worker.protocol';

type RequestBody = WorkerRequest extends infer R
  ? R extends { id: number }
    ? Omit<R, 'id'>
    : never
  : never;

/** Thin promise wrapper around the scan worker. The worker is created on first use. */
@Injectable({ providedIn: 'root' })
export class ScanWorkerService {
  /** Detection/warp and OpenCV work run in separate workers: parsing OpenCV blocks its worker for seconds. */
  private readonly workers: Record<'main' | 'cv', Worker | null> = { main: null, cv: null };
  private nextId = 1;
  private readonly pending = new Map<
    number,
    { resolve: (v: any) => void; reject: (e: Error) => void }
  >();

  call<T>(body: RequestBody, transfer: Transferable[] = []): Promise<T> {
    const kind =
      body.type === 'filter' || body.type === 'deskew' || body.type === 'preload-cv'
        ? 'cv'
        : 'main';
    const worker = this.ensureWorker(kind);
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      worker.postMessage({ ...body, id } as WorkerRequest, transfer);
    });
  }

  private ensureWorker(kind: 'main' | 'cv'): Worker {
    const existing = this.workers[kind];
    if (existing) return existing;
    const worker = new Worker(new URL('../workers/scan.worker', import.meta.url), {
      type: 'module',
    });
    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const msg = event.data;
      const entry = this.pending.get(msg.id);
      if (!entry) return;
      this.pending.delete(msg.id);
      if (msg.ok) entry.resolve(msg.result);
      else entry.reject(new Error(msg.error));
    };
    worker.onerror = (event) => {
      const error = new Error(event.message || 'Worker error');
      for (const entry of this.pending.values()) entry.reject(error);
      this.pending.clear();
      worker.terminate();
      this.workers[kind] = null;
    };
    this.workers[kind] = worker;
    return worker;
  }
}
