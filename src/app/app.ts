import { Component, signal, ChangeDetectionStrategy } from '@angular/core';
import { RouterOutlet } from '@angular/router';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  template: `
    <router-outlet />
    @if (showInstallBanner()) {
      <div
        class="fixed bottom-20 inset-x-4 bg-surface rounded-xl p-4 flex items-center justify-between
                  shadow-lg border border-surface-light z-50"
      >
        <div>
          <div class="text-text text-sm font-semibold">QuickScanR installieren</div>
          <div class="text-text-dim text-xs">Zum Homescreen hinzufügen</div>
        </div>
        <div class="flex gap-2">
          <button class="text-text-muted text-xs px-3 py-2" (click)="dismissInstall()">
            Später
          </button>
          <button
            class="bg-primary text-white text-xs px-4 py-2 rounded-lg font-medium"
            (click)="installApp()"
          >
            Installieren
          </button>
        </div>
      </div>
    }
  `,
  changeDetection: ChangeDetectionStrategy.Eager,
  styles: `
    :host {
      display: block;
      height: 100%;
    }
  `,
})
export class AppComponent {
  private deferredPrompt: any = null;
  readonly showInstallBanner = signal(false);

  constructor() {
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      this.deferredPrompt = e;
      if (!localStorage.getItem('installDismissed')) {
        this.showInstallBanner.set(true);
      }
    });
  }

  async installApp(): Promise<void> {
    if (!this.deferredPrompt) return;
    this.deferredPrompt.prompt();
    await this.deferredPrompt.userChoice;
    this.deferredPrompt = null;
    this.showInstallBanner.set(false);
  }

  dismissInstall(): void {
    localStorage.setItem('installDismissed', '1');
    this.showInstallBanner.set(false);
  }
}
