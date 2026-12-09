import { Injectable, computed, signal } from '@angular/core';
import { DEFAULT_FILTER, FilterSettings, Point, ScanPage } from '../models/scan.models';

@Injectable({ providedIn: 'root' })
export class ScanService {
  private readonly _pages = signal<ScanPage[]>([]);
  private readonly _activePageId = signal<string | null>(null);

  readonly pages = this._pages.asReadonly();
  readonly pageCount = computed(() => this._pages().length);
  readonly activePage = computed(() => {
    const id = this._activePageId();
    return id ? this._pages().find((p) => p.id === id) ?? null : null;
  });

  addPage(originalImage: Blob, processedImage: Blob, thumbnail: string,
    corners: Point[] | null = null,
    filter: FilterSettings = DEFAULT_FILTER,
  ): string {
    const id = crypto.randomUUID();
    const page: ScanPage = {
      id,
      originalImage,
      processedImage,
      thumbnail,
      filter: { ...filter },
      corners,
    };
    this._pages.update((pages) => [...pages, page]);
    this._activePageId.set(id);
    return id;
  }

  updatePage(id: string, updates: Partial<Pick<ScanPage, 'originalImage' | 'processedImage' | 'thumbnail' | 'filter' | 'corners'>>): void {
    this._pages.update((pages) =>
      pages.map((p) => (p.id === id ? { ...p, ...updates } : p))
    );
  }

  removePage(id: string): void {
    const page = this._pages().find((p) => p.id === id);
    if (page) URL.revokeObjectURL(page.thumbnail);
    this._pages.update((pages) => pages.filter((p) => p.id !== id));
    if (this._activePageId() === id) {
      this._activePageId.set(this._pages()[0]?.id ?? null);
    }
  }

  reorderPages(fromIndex: number, toIndex: number): void {
    this._pages.update((pages) => {
      const result = [...pages];
      const [moved] = result.splice(fromIndex, 1);
      result.splice(toIndex, 0, moved);
      return result;
    });
  }

  setActivePage(id: string): void {
    this._activePageId.set(id);
  }

  clearAll(): void {
    this._pages().forEach((p) => URL.revokeObjectURL(p.thumbnail));
    this._pages.set([]);
    this._activePageId.set(null);
  }
}
