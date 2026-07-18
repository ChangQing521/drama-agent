import { app, BrowserWindow } from 'electron';
import path from 'path';
import http from 'http';
import { fork, ChildProcess } from 'child_process';

let mainWindow: BrowserWindow | null = null;
let serverProcess: ChildProcess | null = null;

const SERVER_PORT = 5679;
const DEV_WEB_PORT = 3013;
const isDev = !app.isPackaged;

function startServer() {
  if (isDev) {
    // Dev mode: server is started externally via `yarn dev:server`
    console.log('[Desktop] Dev mode — expecting server on port', SERVER_PORT);
    return;
  }

  // Production: fork the compiled server entry point from extraResources
  const serverEntry = path.join(process.resourcesPath, 'server', 'dist', 'index.js');
  console.log('[Desktop] Starting server from', serverEntry);

  const dbPath = path.join(app.getPath('userData'), 'drama.db');

  serverProcess = fork(serverEntry, [], {
    env: {
      ...process.env,
      PORT: String(SERVER_PORT),
      NODE_ENV: 'production',
      DB_PATH: dbPath,
    },
    silent: true,
  });

  serverProcess.stdout?.on('data', (data: Buffer) => {
    console.log('[Server]', data.toString().trim());
  });

  serverProcess.stderr?.on('data', (data: Buffer) => {
    console.error('[Server]', data.toString().trim());
  });

  serverProcess.on('error', (err) => {
    console.error('[Desktop] Failed to start server:', err);
  });

  serverProcess.on('exit', (code) => {
    console.log('[Desktop] Server exited with code', code);
    serverProcess = null;
  });
}

/** Poll the health endpoint until the server is ready (max 30s) */
function waitForServerReady(): Promise<void> {
  const url = `http://localhost:${SERVER_PORT}/api/health`;
  const deadline = Date.now() + 30_000;

  return new Promise((resolve, reject) => {
    const poll = () => {
      if (Date.now() > deadline) {
        reject(new Error('Server did not become ready within 30 seconds'));
        return;
      }

      http
        .get(url, (res) => {
          if (res.statusCode === 200) {
            console.log('[Desktop] Server is ready');
            resolve();
          } else {
            setTimeout(poll, 500);
          }
        })
        .on('error', () => {
          setTimeout(poll, 500);
        });
    };

    poll();
  });
}

function createWindow() {
  const preloadPath = path.join(app.getAppPath(), 'dist', 'preload.js');

  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    title: 'DramaEngine',
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (isDev) {
    mainWindow.loadURL(`http://localhost:${DEV_WEB_PORT}`);
    mainWindow.webContents.openDevTools();
  } else {
    mainWindow.loadURL(`http://localhost:${SERVER_PORT}`);
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function cleanup() {
  if (serverProcess) {
    console.log('[Desktop] Stopping server...');
    serverProcess.kill();
    serverProcess = null;
  }
}

app.whenReady().then(async () => {
  startServer();

  if (!isDev) {
    try {
      await waitForServerReady();
    } catch (err) {
      console.error('[Desktop]', err);
      app.quit();
      return;
    }
  }

  createWindow();
});

app.on('window-all-closed', () => {
  cleanup();
  app.quit();
});

app.on('activate', () => {
  if (mainWindow === null) {
    createWindow();
  }
});

app.on('before-quit', () => {
  cleanup();
});
