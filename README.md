# qscanr

qscanr (QuickScanR) is a document scanner that runs in the browser. Point the camera at a page, it finds the edges, straightens the page and exports a PDF or JPG. Nothing is uploaded: all processing happens on your device.

**Try it:** https://quickscanr.web.app (installable as an app on your phone)

<p>
  <img src="screenshots/crop.png" alt="Corner detection and crop" width="240">
  <img src="screenshots/edit.png" alt="Filters and result" width="240">
</p>

## Features

- Live edge detection with auto-capture when the page is held steady
- Perspective correction, auto-deskew, manual corner adjustment
- Filters: Auto, black and white, bright, original
- Rotate with a fine dial, multiple pages with drag-and-drop ordering
- Import photos from the gallery (an image without a detected page is kept untouched)
- Export as multi-page PDF (three quality levels) or JPG, share via the Web Share API
- Works offline once installed, no backend

## How it works

- [scanic](https://github.com/marquaye/scanic) (Rust/WebAssembly, under 100 KB) finds the page and corrects the perspective, in a web worker.
- Filters and deskew use OpenCV.js in a second worker. It is only downloaded when the first page is captured.
- Angular, Tailwind, pdf-lib for the PDF.

## Development

```bash
npm install
npm start          # dev server at http://localhost:4200
npm run verify     # type check and production build
```

Add `?debug` to the address to see detection time and corner drift on the camera screen.

`npm run build` copies OpenCV.js from `node_modules` to `public/opencv/` (not committed).

## License

[MIT](LICENSE). The icons are shapes from [Lucide](https://lucide.dev) (ISC), see `src/app/components/icon/icons.ts`.
