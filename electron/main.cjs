const { app, BrowserWindow, ipcMain, dialog, Menu } = require('electron');
const path = require('path');
const fs = require('fs');

let mainWindow = null;

function getSignaturesFilePath() {
  return path.join(app.getPath('userData'), 'signatures.json');
}

function readSignaturesFromDisk() {
  const filePath = getSignaturesFilePath();
  try {
    if (!fs.existsSync(filePath)) {
      return [];
    }
    const raw = fs.readFileSync(filePath, 'utf-8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    console.error('Failed to read signatures.json:', err);
    return [];
  }
}

function writeSignaturesToDisk(signatures) {
  const filePath = getSignaturesFilePath();
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(filePath, JSON.stringify(signatures, null, 2), 'utf-8');
  return true;
}

function createWindow() {
  const iconPath = path.join(__dirname, '..', 'build', 'icon.png');
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1024,
    minHeight: 680,
    title: 'InkSeal PDF',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    backgroundColor: '#0f172a',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  // Hide default Electron menu bar on Windows/Linux for a cleaner modern app chrome,
  // while keeping standard keyboard shortcuts via web app + menu accelerators.
  Menu.setApplicationMenu(null);

  const startUrl = process.env.ELECTRON_START_URL;
  if (startUrl) {
    mainWindow.loadURL(startUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  // Handle opening a PDF passed as a command-line argument (e.g. double-clicking a PDF)
  mainWindow.webContents.on('did-finish-load', () => {
    const cliPdf = process.argv.find(
      (arg) => typeof arg === 'string' && arg.toLowerCase().endsWith('.pdf') && fs.existsSync(arg)
    );
    if (cliPdf && mainWindow) {
      try {
        const bytes = fs.readFileSync(cliPdf);
        mainWindow.webContents.send('open-external-pdf', {
          filePath: cliPdf,
          fileName: path.basename(cliPdf),
          data: bytes.toString('base64'),
        });
      } catch (err) {
        console.error('Failed to load CLI PDF:', err);
      }
    }
  });
}

// IPC Handlers
ipcMain.handle('dialog:openPdf', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Open PDF Document',
    properties: ['openFile'],
    filters: [{ name: 'PDF Documents', extensions: ['pdf'] }],
  });
  if (result.canceled || !result.filePaths.length) return null;
  const filePath = result.filePaths[0];
  const bytes = fs.readFileSync(filePath);
  return {
    filePath,
    fileName: path.basename(filePath),
    data: bytes.toString('base64'),
  };
});

ipcMain.handle('dialog:savePdf', async (_event, { defaultName, base64Data, targetPath }) => {
  let filePath = targetPath;
  if (!filePath) {
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'Save PDF Document',
      defaultPath: defaultName || 'signed-document.pdf',
      filters: [{ name: 'PDF Documents', extensions: ['pdf'] }],
    });
    if (result.canceled || !result.filePath) return null;
    filePath = result.filePath;
    if (!filePath.toLowerCase().endsWith('.pdf')) {
      filePath += '.pdf';
    }
  }
  const buffer = Buffer.from(base64Data, 'base64');
  fs.writeFileSync(filePath, buffer);
  return {
    filePath,
    fileName: path.basename(filePath),
  };
});

ipcMain.handle('signatures:load', async () => {
  return readSignaturesFromDisk();
});

ipcMain.handle('signatures:save', async (_event, signatures) => {
  return writeSignaturesToDisk(signatures);
});

ipcMain.handle('signatures:getPath', async () => {
  return getSignaturesFilePath();
});

ipcMain.handle('signatures:export', async (_event, signatures) => {
  const result = await dialog.showSaveDialog(mainWindow, {
    title: 'Export Signature Vault',
    defaultPath: 'inkseal-signatures.json',
    filters: [{ name: 'InkSeal Signatures', extensions: ['json'] }],
  });
  if (result.canceled || !result.filePath) return null;
  fs.writeFileSync(result.filePath, JSON.stringify(signatures, null, 2), 'utf-8');
  return result.filePath;
});

ipcMain.handle('signatures:import', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Import Signature Vault',
    properties: ['openFile'],
    filters: [{ name: 'InkSeal Signatures', extensions: ['json'] }],
  });
  if (result.canceled || !result.filePaths.length) return null;
  const raw = fs.readFileSync(result.filePaths[0], 'utf-8');
  const parsed = JSON.parse(raw);
  return Array.isArray(parsed) ? parsed : [];
});

ipcMain.handle('app:getInfo', async () => {
  return {
    version: app.getVersion(),
    platform: process.platform,
    signaturesPath: getSignaturesFilePath(),
  };
});

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
