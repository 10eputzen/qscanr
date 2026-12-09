# AGENTS.md

Guidance for coding agents working on qscanr. Human contributors: see [CONTRIBUTING.md](CONTRIBUTING.md).

## Project

Browser document scanner (Angular, standalone components, zoneless, signals). Detection and warp run in a web worker with scanic; filters and deskew run in a second worker with OpenCV.js, loaded lazily.

## Checks

Run before every push; CI runs the same:

```bash
npm run verify
```

## Rules

- Keep image processing off the UI thread: detection, warp, filters and deskew belong in `src/app/workers/`.
- Imported images without a detected page stay byte for byte unchanged. Do not re-encode them.
- Test images and screenshots must not contain personal or confidential data.
- Commits use a GitHub noreply address. No email addresses, local paths or machine names in code, commits or pull requests.
- No instance values or secrets in the repository (hosting project names, keys, tokens).
