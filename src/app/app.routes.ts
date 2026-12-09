import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', loadComponent: () => import('./pages/home/home.page').then(m => m.HomePage) },
  { path: 'scan', loadComponent: () => import('./pages/camera/camera.page').then(m => m.CameraPage) },
  { path: 'edit/:id', loadComponent: () => import('./pages/editor/editor.page').then(m => m.EditorPage) },
  { path: 'pages', loadComponent: () => import('./pages/page-overview/page-overview.page').then(m => m.PageOverviewPage) },
  { path: 'preview/:id', loadComponent: () => import('./pages/preview/preview.page').then(m => m.PreviewPage) },
  { path: 'export', loadComponent: () => import('./pages/export/export.page').then(m => m.ExportPage) },
  { path: '**', redirectTo: '' },
];
