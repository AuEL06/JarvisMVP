const { app, BrowserWindow, ipcMain, screen, Tray, Menu, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');
const crypto = require('node:crypto');
const { pathToFileURL } = require('node:url');
const { shell } = require('electron');
const { spawn } = require('child_process');
const {
  EDGE_MARGIN,
  ORB_SIZE,
  clampOrbPosition,
  restoreOrbPosition,
  snapOrbPosition,
} = require('./orb-position.cjs');

const isDev = !app.isPackaged;
const useDevServer = process.env.JARVIS_DEV === '1' && isDev;
const BASE_URL = useDevServer
  ? 'http://localhost:5173'
  : path.join(__dirname, '../dist/index.html');
const apiToken = crypto.randomBytes(32).toString('base64url');
const packagedRendererUrl = useDevServer ? null : pathToFileURL(BASE_URL).href;

let mainWindow = null;

function isTrustedRendererUrl(value) {
  try {
    const parsed = new URL(value);
    if (useDevServer) return parsed.origin === new URL(BASE_URL).origin;
    return parsed.href.split(/[?#]/, 1)[0] === packagedRendererUrl;
  } catch {
    return false;
  }
}

function requireTrustedRenderer(event) {
  const senderUrl = event.senderFrame?.url || event.sender?.getURL?.() || '';
  if (!isTrustedRendererUrl(senderUrl)) throw new Error('Untrusted IPC sender');
}

function hardenLocalWindow(window) {
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event, url) => {
    if (!isTrustedRendererUrl(url)) event.preventDefault();
  });
  window.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => {
    callback(false);
  });
}

function isSafeHttpUrl(value) {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function postOperationalEvent(event) {
  const body = JSON.stringify(event);
  const request = http.request({
    hostname: '127.0.0.1', port: 8765, path: '/api/events', method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(body),
      'X-Jarvis-Token': apiToken,
    },
    timeout: 1500,
  });
  request.on('error', () => {});
  request.on('timeout', () => request.destroy());
  request.end(body);
}

async function openNewsUrl(value) {
  if (!isSafeHttpUrl(value)) return false;
  let browserWindow;
  let fallbackStarted = false;
  const fallback = async () => {
    if (fallbackStarted) return false;
    fallbackStarted = true;
    if (browserWindow && !browserWindow.isDestroyed()) browserWindow.destroy();
    await shell.openExternal(value);
    return true;
  };
  try {
    browserWindow = new BrowserWindow({
      width: 1100,
      height: 760,
      show: false,
      title: 'Jarvis News',
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webSecurity: true,
      },
    });
    browserWindow.webContents.setWindowOpenHandler(({ url }) => {
      if (isSafeHttpUrl(url)) openNewsUrl(url).catch(() => {});
      return { action: 'deny' };
    });
    browserWindow.webContents.on('will-navigate', (event, url) => {
      if (!isSafeHttpUrl(url)) event.preventDefault();
    });
    browserWindow.webContents.on('will-redirect', (event, url) => {
      if (!isSafeHttpUrl(url)) event.preventDefault();
    });
    browserWindow.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => {
      callback(false);
    });
    browserWindow.webContents.once('did-fail-load', () => { fallback().catch(() => {}); });
    browserWindow.once('ready-to-show', () => browserWindow?.show());
    await browserWindow.loadURL(value);
    return true;
  } catch {
    return fallback();
  }
}
function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function getMainSizes() {
  const { width: sw, height: sh } = screen.getPrimaryDisplay().workAreaSize;
  const width = clamp(Math.round(sw * 0.82), 1100, 1600);
  const height = clamp(Math.round(sh * 0.8), 720, 1000);
  return { width, height };
}

const SYSTEM_METRICS_TTL_MS = 5000;
let systemMetricsSnapshot = null;
let systemMetricsSnapshotAt = 0;
let systemMetricsInFlight = null;

function collectSystemMetrics() {
  const scriptPath = path.join(__dirname, 'system-metrics.ps1');
  const script = fs.readFileSync(scriptPath, 'utf8');
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  return new Promise((resolve, reject) => {
    const ps = spawn('powershell.exe', ['-NoProfile', '-EncodedCommand', encoded]);
    let stdout = '';
    let stderr = '';
    let settled = false;
    const finish = (error, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      if (error) reject(error);
      else resolve(value);
    };
    ps.stdout.on('data', (data) => { stdout += data.toString(); });
    ps.stderr.on('data', (data) => { stderr += data.toString(); });
    ps.on('close', (code) => {
      try {
        if (code !== 0) throw new Error(stderr.trim() || `PowerShell exited with code ${code}`);
        finish(null, JSON.parse(stdout.trim()));
      } catch (error) {
        finish(error);
      }
    });
    ps.on('error', (error) => finish(error));
    const timeout = setTimeout(() => {
      try { ps.kill(); } catch {}
      finish(new Error('System metrics collection timed out after 25 seconds'));
    }, 25000);
  });
}

function copySystemMetrics(metrics, stale = metrics.stale, error = metrics.error) {
  return { ...JSON.parse(JSON.stringify(metrics)), stale, error };
}

function staleSystemMetrics(error) {
  if (!systemMetricsSnapshot) return unavailableSystemMetrics(error);
  return copySystemMetrics(systemMetricsSnapshot, true, error);
}

async function getSystemMetrics() {
  const cacheAge = Date.now() - systemMetricsSnapshotAt;
  if (systemMetricsSnapshot && cacheAge < SYSTEM_METRICS_TTL_MS) {
    return copySystemMetrics(systemMetricsSnapshot);
  }

  if (!systemMetricsInFlight) {
    systemMetricsInFlight = Promise.resolve()
      .then(collectSystemMetrics)
      .then((metrics) => {
        systemMetricsSnapshot = copySystemMetrics(metrics);
        systemMetricsSnapshotAt = Date.now();
        return metrics;
      })
      .finally(() => { systemMetricsInFlight = null; });
  }

  if (systemMetricsSnapshot) {
    systemMetricsInFlight.catch((error) => {
      postOperationalEvent({
        category: 'system', severity: 'warning', source: 'metrics.failed',
        summary: 'System metrics refresh failed', details: { error: error.message },
        entity_ref: 'system-metrics',
      });
    });
    return staleSystemMetrics('System metrics refresh is in progress; showing the last successful snapshot');
  }

  try {
    return copySystemMetrics(await systemMetricsInFlight);
  } catch (error) {
    postOperationalEvent({
      category: 'system', severity: 'warning', source: 'metrics.failed',
      summary: 'System metrics collection failed', details: { error: error.message },
      entity_ref: 'system-metrics',
    });
    return staleSystemMetrics(error.message);
  }
}

function unavailableSystemMetrics(error) {
  return {
    captured_at: new Date().toISOString(),
    source: 'Electron PowerShell collector',
    unsupported: ['cpu', 'gpu', 'memory', 'disks', 'network', 'processes', 'services'],
    stale: false,
    error: error || 'System metrics unavailable',
    cpu: null,
    gpu: null,
    memory: null,
    disks: [],
    network: null,
    processes: [],
    services: [],
  };
}

let orbWindow = null;
let settingsWindow = null;
let personaWindow = null;
let dashboardWindow = null;
let backendProcess = null;
let tray = null;

function getOrbPositionPath() {
  return path.join(app.getPath('userData'), 'orb-position.json');
}

function readOrbPosition() {
  try {
    const parsed = JSON.parse(fs.readFileSync(getOrbPositionPath(), 'utf8'));
    if (Number.isFinite(parsed?.x) && Number.isFinite(parsed?.y)) {
      return { x: parsed.x, y: parsed.y };
    }
  } catch {
    // A missing or malformed position falls back to the primary display.
  }
  return null;
}

function persistOrbPosition(position) {
  const positionPath = getOrbPositionPath();
  const temporaryPath = `${positionPath}.tmp`;
  try {
    fs.mkdirSync(path.dirname(positionPath), { recursive: true });
    fs.writeFileSync(temporaryPath, JSON.stringify(position), 'utf8');
    fs.renameSync(temporaryPath, positionPath);
  } catch (error) {
    console.error('Unable to persist orb position', error);
    try { fs.rmSync(temporaryPath, { force: true }); } catch {}
  }
}

function defaultOrbPosition() {
  const { workArea } = screen.getPrimaryDisplay();
  return {
    x: workArea.x + workArea.width - ORB_SIZE - 24,
    y: workArea.y + workArea.height - ORB_SIZE - 24,
  };
}

function setOrbPosition(position, animate = false) {
  if (!orbWindow || orbWindow.isDestroyed()) return;
  orbWindow.setBounds({
    x: Math.round(position.x),
    y: Math.round(position.y),
    width: ORB_SIZE,
    height: ORB_SIZE,
  }, animate);
}

function restoreVisibleOrbPosition() {
  if (!orbWindow || orbWindow.isDestroyed()) return;
  const [x, y] = orbWindow.getPosition();
  const position = restoreOrbPosition({ x, y }, screen.getAllDisplays(), ORB_SIZE, EDGE_MARGIN);
  setOrbPosition(position);
  persistOrbPosition(position);
}

function startBackend() {
  if (backendProcess) return;
  const backendPath = app.isPackaged
    ? path.join(process.resourcesPath, 'backend')
    : path.join(__dirname, '../backend');
  const pythonExe = path.join(backendPath, '.venv/Scripts/python.exe');
  const args = ['-m', 'uvicorn', 'app.main:app', '--host', '127.0.0.1', '--port', '8765'];

  if (!fs.existsSync(pythonExe)) {
    console.error(`Backend Python not found at ${pythonExe}`);
    return;
  }

  backendProcess = spawn(pythonExe, args, {
    cwd: backendPath,
    detached: false,
    windowsHide: true,
    env: {
      ...process.env,
      JARVIS_API_TOKEN: apiToken,
      JARVIS_DB_DIR: path.join(app.getPath('userData'), 'data'),
    },
  });

  backendProcess.stdout.on('data', (data) => {
    console.log(`[Backend] ${data.toString().trim()}`);
  });

  backendProcess.stderr.on('data', (data) => {
    console.error(`[Backend Error] ${data.toString().trim()}`);
  });

  backendProcess.on('exit', (code) => {
    console.log(`Backend exited with code ${code}`);
    backendProcess = null;
  });
}

function stopBackend() {
  if (backendProcess) {
    backendProcess.kill();
    backendProcess = null;
  }
}

function setAutoStart(enabled) {
  app.setLoginItemSettings({
    openAtLogin: enabled,
    path: process.execPath,
  });
}

function createTray() {
  const candidates = [
    path.join(__dirname, '..', 'build', 'icon.ico'),
    path.join(__dirname, '..', 'build', 'icon.png'),
    path.join(__dirname, 'tray-icon.png'),
  ];
  let iconPath = null;
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      iconPath = p;
      break;
    }
  }
  let icon;
  if (iconPath) {
    icon = nativeImage.createFromPath(iconPath);
    if (process.platform === 'darwin') {
      icon = icon.resize({ width: 16, height: 16 });
    } else if (process.platform === 'win32') {
      icon = icon.resize({ width: 16, height: 16 });
    }
  } else {
    icon = nativeImage.createEmpty();
  }
  tray = new Tray(icon);
  const contextMenu = Menu.buildFromTemplate([
    { label: '打开 Jarvis', click: () => showMainHideOrb() },
    { label: '设置', click: () => createWindowByType('settings') },
    { label: '画像', click: () => createWindowByType('persona') },
    { type: 'separator' },
    {
      label: '退出',
      click: () => {
        app.isQuiting = true;
        stopBackend();
        app.quit();
      },
    },
  ]);
  tray.setToolTip('Jarvis');
  tray.setContextMenu(contextMenu);
  tray.on('click', () => showMainHideOrb());
}

function createMainWindow() {
  if (mainWindow) {
    mainWindow.show();
    return;
  }

  const { width, height } = getMainSizes();
  mainWindow = new BrowserWindow({
    width,
    height,
    frame: false,
    transparent: true,
    alwaysOnTop: false,
    movable: true,
    show: false,
    backgroundColor: '#00000000',
    useContentSize: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });

  hardenLocalWindow(mainWindow);

  mainWindow.loadURL(BASE_URL);

  mainWindow.once('ready-to-show', () => {
    const { width: screenW, height: screenH } = screen.getPrimaryDisplay().workAreaSize;
    const [w, h] = mainWindow.getSize();
    const x = Math.round((screenW - w) / 2);
    const y = Math.round((screenH - h) / 2);
    mainWindow.setPosition(x, y);
    mainWindow.show();
  });

  mainWindow.on('close', (event) => {
    if (!app.isQuiting) {
      event.preventDefault();
      showOrbHideMain();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function createOrbWindow() {
  if (orbWindow) {
    orbWindow.show();
    return;
  }

  const savedPosition = readOrbPosition();
  const initialPosition = savedPosition
    ? restoreOrbPosition(savedPosition, screen.getAllDisplays(), ORB_SIZE, EDGE_MARGIN)
    : defaultOrbPosition();
  orbWindow = new BrowserWindow({
    width: ORB_SIZE,
    height: ORB_SIZE,
    x: initialPosition.x,
    y: initialPosition.y,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    movable: true,
    show: false,
    backgroundColor: '#00000000',
    hasShadow: false,
    thickFrame: false,
    focusable: false,
    useContentSize: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });

  hardenLocalWindow(orbWindow);

  const url = useDevServer ? `${BASE_URL}/?view=orb` : `${BASE_URL}?view=orb`;
  orbWindow.loadURL(url);

  orbWindow.on('closed', () => {
    orbWindow = null;
  });
}

function showMainHideOrb() {
  if (orbWindow) orbWindow.hide();
  if (!mainWindow) createMainWindow();
  if (mainWindow) {
    mainWindow.show();
    mainWindow.focus();
  }
}

function showOrbHideMain() {
  if (mainWindow) mainWindow.hide();
  if (!orbWindow) createOrbWindow();
  if (orbWindow) orbWindow.show();
}

function createWindowByType(type) {
  const configs = {
    settings: { width: 560, height: 680, window: settingsWindow },
    persona: { width: 520, height: 640, window: personaWindow },
    dashboard: { width: 520, height: 640, window: dashboardWindow },
  };
  const config = configs[type];
  if (!config) return;
  if (config.window) {
    config.window.show();
    return;
  }

  const win = new BrowserWindow({
    width: config.width,
    height: config.height,
    frame: false,
    transparent: true,
    alwaysOnTop: false,
    movable: true,
    show: false,
    backgroundColor: '#00000000',
    useContentSize: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });

  hardenLocalWindow(win);

  const url = useDevServer ? `${BASE_URL}/?view=${type}` : `${BASE_URL}?view=${type}`;
  win.loadURL(url);

  win.once('ready-to-show', () => {
    const { width: screenWidth, height: screenHeight } = screen.getPrimaryDisplay().workAreaSize;
    const x = Math.round((screenWidth - config.width) / 2);
    const y = Math.round((screenHeight - config.height) / 2);
    win.setPosition(x, y);
    win.show();
  });

  win.on('closed', () => {
    if (type === 'settings') settingsWindow = null;
    if (type === 'persona') personaWindow = null;
    if (type === 'dashboard') dashboardWindow = null;
  });

  if (type === 'settings') settingsWindow = win;
  if (type === 'persona') personaWindow = win;
  if (type === 'dashboard') dashboardWindow = win;
}

ipcMain.handle('jarvis', async (event, payload) => {
  requireTrustedRenderer(event);
  if (!payload || typeof payload.action !== 'string') throw new Error('Invalid IPC payload');
  const { action, data } = payload;
  switch (action) {
    case 'get-api-token':
      return apiToken;
    case 'open-chat':
      showMainHideOrb();
      return true;
    case 'open-settings':
      createWindowByType('settings');
      return true;
    case 'open-persona':
      createWindowByType('persona');
      return true;
    case 'open-dashboard':
      createWindowByType('dashboard');
      return true;
    case 'close-confirmed': {
      const choice = data?.choice;
      if (choice === 'quit') {
        app.isQuiting = true;
        stopBackend();
        app.quit();
      } else if (choice === 'tray') {
        showOrbHideMain();
      }
      return true;
    }
    case 'resize-main': {
      // HUD 模式下主窗口尺寸固定，不再动态调整
      return true;
    }
    case 'move-orb': {
      if (orbWindow && Number.isFinite(data?.x) && Number.isFinite(data?.y)) {
        const point = { x: data.x + (ORB_SIZE / 2), y: data.y + (ORB_SIZE / 2) };
        const display = screen.getDisplayNearestPoint(point);
        setOrbPosition(clampOrbPosition(data, display.workArea, ORB_SIZE));
      }
      return true;
    }
    case 'end-orb-drag': {
      if (orbWindow && !orbWindow.isDestroyed()) {
        const [x, y] = orbWindow.getPosition();
        const point = { x: x + (ORB_SIZE / 2), y: y + (ORB_SIZE / 2) };
        const display = screen.getDisplayNearestPoint(point);
        const position = snapOrbPosition({ x, y }, display.workArea, ORB_SIZE, EDGE_MARGIN);
        setOrbPosition(position, true);
        persistOrbPosition(position);
        return position;
      }
      return null;
    }
    case 'open-orb-menu': {
      if (!orbWindow || orbWindow.isDestroyed()) return false;
      const menu = Menu.buildFromTemplate([
        { label: '打开 Jarvis', click: () => showMainHideOrb() },
        { label: '设置', click: () => createWindowByType('settings') },
        { label: '暂停或恢复截图', click: () => orbWindow?.webContents.send('jarvis-action', { action: 'toggle-pause' }) },
        { type: 'separator' },
        {
          label: '退出',
          click: () => {
            app.isQuiting = true;
            stopBackend();
            app.quit();
          },
        },
      ]);
      menu.popup({ window: orbWindow });
      return true;
    }
    case 'set-auto-start': {
      setAutoStart(!!data?.enabled);
      return true;
    }
    case 'quit': {
      app.isQuiting = true;
      stopBackend();
      app.quit();
      return true;
    }
    case 'close-window': {
      const win = BrowserWindow.fromWebContents(event.sender);
      if (win) {
        if (win === mainWindow) {
          showOrbHideMain();
        } else {
          win.close();
        }
      }
      return true;
    }
    case 'minimize-window': {
      const win = BrowserWindow.fromWebContents(event.sender);
      if (win) win.minimize();
      return true;
    }
    case 'toggle-pause': {
      // 预留：后续可通知后端暂停/恢复截图
      return true;
    }
    case 'system-metrics':
      return getSystemMetrics();
    case 'open-news':
      return openNewsUrl(data?.url);
    case 'open-soul-file': {
      const soulPath = path.join(app.getPath('appData'), 'JarvisMVP', 'soul.md');
      if (!fs.existsSync(soulPath)) return false;
      return (await shell.openPath(soulPath)) === '';
    }
    default:
      return false;
  }
});

app.whenReady().then(() => {
  startBackend();
  createMainWindow();
  createTray();
  setAutoStart(false);

  screen.on('display-added', restoreVisibleOrbPosition);
  screen.on('display-removed', restoreVisibleOrbPosition);
  screen.on('display-metrics-changed', restoreVisibleOrbPosition);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
  });
});

app.on('window-all-closed', () => {
  // Keep running on Windows for tray experience
});

app.on('before-quit', () => {
  app.isQuiting = true;
  stopBackend();
});
