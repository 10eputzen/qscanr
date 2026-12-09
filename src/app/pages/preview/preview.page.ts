import {
  Component,
  OnInit,
  OnDestroy,
  inject,
  signal,
  ChangeDetectionStrategy,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { ScanService } from '../../services/scan.service';

@Component({
  selector: 'app-preview',
  template: `
    @if (imageUrl()) {
      <div class="preview-viewport">
        <img [src]="imageUrl()" alt="Vorschau" />
      </div>
      <div
        class="fixed bottom-0 left-0 right-0 z-10 px-6 py-4 pb-8 flex flex-col gap-3 bg-gradient-to-t from-black/80 to-transparent"
      >
        <button class="w-full py-2 text-sm text-white/60" (click)="goBack()">Zur&uuml;ck</button>
        <button
          class="w-full py-3 rounded-xl bg-accent text-black text-sm font-semibold"
          (click)="goEdit()"
        >
          Bearbeiten
        </button>
      </div>
    }
  `,
  changeDetection: ChangeDetectionStrategy.Eager,
  styles: `
    :host {
      display: block;
      height: 100%;
      background: black;
    }
    .preview-viewport {
      width: 100%;
      height: 100%;
      overflow: auto;
      -webkit-overflow-scrolling: touch;
    }
    .preview-viewport img {
      width: 100%;
      display: block;
    }
  `,
})
export class PreviewPage implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly scan = inject(ScanService);

  readonly imageUrl = signal<string>('');
  private pageId = '';
  private originalViewport = '';

  ngOnInit(): void {
    this.pageId = this.route.snapshot.paramMap.get('id') ?? '';
    const page = this.scan.pages().find((p) => p.id === this.pageId);
    if (!page) {
      this.router.navigate(['/pages']);
      return;
    }
    this.imageUrl.set(URL.createObjectURL(page.processedImage));
    this.enableZoom();
  }

  ngOnDestroy(): void {
    const url = this.imageUrl();
    if (url) URL.revokeObjectURL(url);
    this.disableZoom();
  }

  private enableZoom(): void {
    const meta = document.querySelector('meta[name="viewport"]');
    if (meta) {
      this.originalViewport = meta.getAttribute('content') ?? '';
      meta.setAttribute('content', 'width=device-width, initial-scale=1, viewport-fit=cover');
    }
  }

  private disableZoom(): void {
    const meta = document.querySelector('meta[name="viewport"]');
    if (meta && this.originalViewport) {
      meta.setAttribute('content', this.originalViewport);
    }
  }

  goBack(): void {
    this.router.navigate(['/pages']);
  }

  goEdit(): void {
    this.scan.setActivePage(this.pageId);
    this.router.navigate(['/edit', this.pageId]);
  }
}
