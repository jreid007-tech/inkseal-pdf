# InkSeal PDF

A fast, 100% offline, cross-platform PDF editor and document signer with a persistent local **Signature Vault** — built for **Windows** and **Linux** (plus macOS).

## Downloads

Pre-built installers and portable packages are available on the **[GitHub Releases](https://github.com/jreid007-tech/inkseal-pdf/releases)** page:

| Platform | Package | Notes |
| --- | --- | --- |
| **Windows (x64)** | `InkSeal-PDF-*-win-x64-setup.exe` | Standard Windows installer (Start Menu & Desktop shortcuts) |
| **Windows (x64)** | `InkSeal-PDF-*-win-x64-portable.exe` | Standalone single-file portable executable (no install) |
| **Windows (x64)** | `InkSeal-PDF-*-win-x64.zip` | Portable zip archive |
| **Linux (x64)** | `InkSeal-PDF-*-linux-x86_64.AppImage` | Single-file portable Linux app (`chmod +x` and run) |
| **Linux (x64)** | `InkSeal-PDF-*-linux-amd64.deb` | Debian / Ubuntu / Pop!_OS package |

## Screenshots

### PDF Editor & Document Signing Workspace
![InkSeal PDF Editor Workspace](docs/screenshots/editor-signed.png)

### Create & Save Signature (Draw, Type, or Upload)
![Create and Save Signature Modal](docs/screenshots/signature-modal.png)

### Welcome Screen & Persistent Signature Vault
![InkSeal PDF Welcome Screen](docs/screenshots/welcome.png)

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

## Running Tests

```bash
npm test
```
