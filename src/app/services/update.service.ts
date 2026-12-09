import { Injectable } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class UpdateService {
  async init(): Promise<void> {
    if (!('serviceWorker' in navigator)) return;

    try {
      await navigator.serviceWorker.register('/sw.js');
    } catch (e) {
      console.warn('SW registration failed:', e);
    }
  }
}
