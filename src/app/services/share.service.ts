import { Injectable } from '@angular/core';

@Injectable({ providedIn: 'root' })
export class ShareService {
  readonly canShare = 'share' in navigator && 'canShare' in navigator;

  async share(blob: Blob, filename: string): Promise<void> {
    const file = new File([blob], filename, { type: blob.type });

    if (this.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({
        title: filename,
        files: [file],
      });
    } else {
      this.download(blob, filename);
    }
  }

  download(blob: Blob, filename: string): void {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }
}
