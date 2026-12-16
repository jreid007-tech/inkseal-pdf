# InkSeal PDF

A fast, 100% offline, cross-platform PDF editor and document signer with a persistent local **Signature Vault** — built for **Linux** and **Windows** (plus macOS).

## Features

- **Persistent Signature Vault**:
  - **Draw** smooth handwritten signatures or initials with customizable ink color and pen thickness.
  - **Type** signatures using 4 bundled offline cursive/calligraphy fonts (*Great Vibes*, *Dancing Script*, *Sacramento*, *Caveat*).
  - **Upload** an image/photo of a handwritten signature with automatic white-background removal and auto-cropping.
  - Saved locally on disk (`~/.config/inkseal-pdf/signatures.json` on Linux, `%APPDATA%\inkseal-pdf\signatures.json` on Windows).
  - **Export / Import Vault (`.json`)** to back up or transfer saved signatures between Windows and Linux machines.
- **Full PDF Editing & Annotation**:
  - One-click signature & initials placement (drag, aspect-locked resize, rotate, duplicate).
  - **Text boxes** (Helvetica / Times New Roman / Courier, bold/italic, custom size, color, optional white cover background).
  - **Whiteout / Black Redact** rectangles to cover existing PDF text cleanly.
  - **Freehand Draw (Ink)**, **Highlighter**, **Shapes** (rectangle, ellipse, line), **Checkmark (✓)**, **Cross (✗)**, **Today's Date stamp**, and **Image / Logo insertion**.
  - **AcroForm support**: Fill interactive PDF text fields and checkboxes, with optional form flattening on save.
  - **Page Management**: Reorder pages, rotate 90° CW, duplicate, delete, insert blank pages, and **Merge** another PDF.
  - **Undo / Redo**, Zoom, Drag-and-Drop PDF opening, and native Save / Save As dialogs.

## Quick Start (Development)

```bash
npm install
npm run dev:electron
```

## Build Distributables

### Linux (`.AppImage` + `.deb`)
```bash
npm run pack:linux
```

### Windows (Portable `.exe`, NSIS Installer `.exe`, and `.zip`)
```bash
npm run pack:win
```
> On Linux, `npm run pack:win-portable` creates a ready-to-run Windows x64 `.zip` bundle (unzip on Windows and double-click `InkSeal PDF.exe`) without needing Wine. Running `npm run pack:win` on Windows (or via the included `.github/workflows/release.yml` GitHub Actions workflow) produces the standalone single-file Portable `.exe` and NSIS Installer `.exe` as well.

## Running Tests

```bash
npm test
```
