import { Injectable, signal } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class CameraService {
  private stream: MediaStream | null = null;
  private track: MediaStreamTrack | null = null;
  private videoElement: HTMLVideoElement | null = null;

  readonly active = signal(false);
  readonly flashSupported = signal(false);
  readonly flashOn = signal(false);
  readonly error = signal<string | null>(null);

  async start(videoElement: HTMLVideoElement): Promise<void> {
    try {
      this.videoElement = videoElement;
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'environment',
          width: { ideal: 4032 },
          height: { ideal: 3024 },
        },
        audio: false,
      });

      videoElement.srcObject = this.stream;
      await videoElement.play();

      this.track = this.stream.getVideoTracks()[0];
      this.active.set(true);
      this.error.set(null);

      const capabilities = this.track.getCapabilities?.() as any;
      const hasTorch = capabilities?.torch === true;
      this.flashSupported.set(hasTorch);

      // Auto-enable flash after short delay (torch needs stream to settle)
      if (hasTorch) {
        setTimeout(async () => {
          if (!this.track || this.flashOn()) return;
          try {
            await this.track.applyConstraints({ advanced: [{ torch: true } as any] });
            this.flashOn.set(true);
          } catch { /* ignore */ }
        }, 500);
      }
    } catch (e) {
      this.error.set('Kamera-Zugriff nicht möglich. Bitte Berechtigung erteilen.');
      this.active.set(false);
    }
  }

  async toggleFlash(): Promise<void> {
    if (!this.track || !this.flashSupported()) return;
    const newState = !this.flashOn();
    try {
      await this.track.applyConstraints({ advanced: [{ torch: newState } as any] });
      this.flashOn.set(newState);
    } catch {
      // Flash toggle failed silently
    }
  }

  async capture(): Promise<Blob | null> {
    if (!this.stream || !this.track || !this.videoElement) return null;

    // Try ImageCapture API first — gives full sensor resolution (higher than video stream)
    try {
      if ('ImageCapture' in window) {
        const imageCapture = new (window as any).ImageCapture(this.track);
        const blob = await imageCapture.takePhoto({ imageWidth: 4032 });
        return blob;
      }
    } catch {
      // Fallback to canvas capture below
    }

    const canvas = new OffscreenCanvas(this.videoElement.videoWidth, this.videoElement.videoHeight);
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(this.videoElement, 0, 0);

    return canvas.convertToBlob({ type: 'image/jpeg', quality: 0.95 });
  }

  stop(): void {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.track = null;
    this.videoElement = null;
    this.active.set(false);
    this.flashOn.set(false);
  }
}
