import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSyncServer } from '../server/localSyncServer.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const APP_ROOT = path.resolve(__dirname, '..');
const DIST_DIR = path.join(APP_ROOT, 'dist');
const ICON_PATH = path.join(APP_ROOT, 'public', 'icon.png');

const DEFAULT_PORT = Number(process.env.WORKBENCH_PORT || 4174);

let mainWindow = null;
let syncServer = null;
let activePort = DEFAULT_PORT;
let currentNovelRoot = '';

function getDesktopConfigPath() {
  return path.join(app.getPath('userData'), 'desktop-config.json');
}

function getSyncStatePath() {
  return path.join(app.getPath('userData'), 'workbench-sync.json');
}

function loadDesktopConfig() {
  try {
    const file = getDesktopConfigPath();
    if (fs.existsSync(file)) {
      return JSON.parse(fs.readFileSync(file, 'utf8')) || {};
    }
  } catch {
    // ignore
  }
  return {};
}

function saveDesktopConfig(patch) {
  try {
    const file = getDesktopConfigPath();
    const prev = loadDesktopConfig();
    const next = { ...prev, ...patch };
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(next, null, 2), 'utf8');
  } catch {
    // ignore
  }
}

function looksLikeNovelRoot(dir) {
  if (!dir || !fs.existsSync(dir)) return false;
  return (
    fs.existsSync(path.join(dir, '设定', '总设定集.md')) ||
    fs.existsSync(path.join(dir, '第一卷')) ||
    fs.existsSync(path.join(dir, '初始大纲.md'))
  );
}

function searchUpwardsForNovelRoot(startDir, maxDepth = 6) {
  let cursor = path.resolve(startDir);
  for (let i = 0; i <= maxDepth; i += 1) {
    if (looksLikeNovelRoot(cursor)) return cursor;
    const parent = path.dirname(cursor);
    if (parent === cursor) break;
    cursor = parent;
  }
  return null;
}

async function resolveInitialNovelRoot() {
  if (process.env.NOVEL_ROOT && fs.existsSync(process.env.NOVEL_ROOT)) {
    return path.resolve(process.env.NOVEL_ROOT);
  }

  const saved = loadDesktopConfig().novelRoot;
  if (saved && fs.existsSync(saved)) {
    return path.resolve(saved);
  }

  const probeStarts = [
    APP_ROOT,
    path.dirname(process.execPath),
    process.cwd(),
  ];
  for (const start of probeStarts) {
    const found = searchUpwardsForNovelRoot(start, 6);
    if (found) {
      saveDesktopConfig({ novelRoot: found });
      return found;
    }
  }

  const fallback = path.join(app.getPath('documents'), 'SurvivorNovel');
  fs.mkdirSync(fallback, { recursive: true });
  return fallback;
}

function listenServer(server, port) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '0.0.0.0', () => {
      server.removeListener('error', reject);
      const addr = server.address();
      resolve(typeof addr === 'object' && addr ? addr.port : port);
    });
  });
}

async function startEmbeddedSyncServer(novelRoot) {
  if (syncServer) {
    await new Promise((resolve) => syncServer.close(() => resolve()));
    syncServer = null;
  }

  currentNovelRoot = novelRoot;
  const server = createSyncServer({
    novelRoot,
    serveDist: true,
    distDir: DIST_DIR,
    stateFile: getSyncStatePath(),
    port: DEFAULT_PORT,
  });

  try {
    activePort = await listenServer(server, DEFAULT_PORT);
  } catch (err) {
    if (err && err.code === 'EADDRINUSE') {
      activePort = await listenServer(server, 0);
    } else {
      throw err;
    }
  }

  syncServer = server;
  return activePort;
}

async function promptSwitchNovelRoot() {
  const result = await dialog.showOpenDialog(mainWindow || undefined, {
    title: '选择小说工作区根目录（包含 设定/、第一卷/ 的文件夹）',
    defaultPath: currentNovelRoot || undefined,
    properties: ['openDirectory', 'createDirectory'],
  });
  if (result.canceled || result.filePaths.length === 0) return null;

  const picked = path.resolve(result.filePaths[0]);
  saveDesktopConfig({ novelRoot: picked });
  await startEmbeddedSyncServer(picked);
  if (mainWindow && !mainWindow.isDestroyed()) {
    await mainWindow.loadURL(`http://127.0.0.1:${activePort}`);
  }
  return picked;
}

function buildAppMenu() {
  const template = [
    {
      label: '文件',
      submenu: [
        {
          label: '切换小说目录...',
          click: () => {
            promptSwitchNovelRoot();
          },
        },
        {
          label: '在资源管理器中打开小说目录',
          click: () => {
            if (currentNovelRoot) shell.openPath(currentNovelRoot);
          },
        },
        { type: 'separator' },
        { label: '退出工作台', role: 'quit' },
      ],
    },
    {
      label: '编辑',
      submenu: [
        { label: '撤销', role: 'undo' },
        { label: '重做', role: 'redo' },
        { type: 'separator' },
        { label: '剪切', role: 'cut' },
        { label: '复制', role: 'copy' },
        { label: '粘贴', role: 'paste' },
        { label: '全选', role: 'selectAll' },
      ],
    },
    {
      label: '视图',
      submenu: [
        { label: '重新加载', role: 'reload' },
        { type: 'separator' },
        { label: '放大', role: 'zoomIn' },
        { label: '缩小', role: 'zoomOut' },
        { label: '重置缩放', role: 'resetZoom' },
        { type: 'separator' },
        { label: '全屏切换', role: 'togglefullscreen' },
        { label: '开发者工具', role: 'toggleDevTools' },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createMainWindow() {
  const cfg = loadDesktopConfig();
  const bounds = cfg.windowBounds || { width: 1280, height: 820 };

  mainWindow = new BrowserWindow({
    width: Math.max(960, Number(bounds.width) || 1280),
    height: Math.max(640, Number(bounds.height) || 820),
    minWidth: 900,
    minHeight: 600,
    title: '幸存者工作台',
    icon: fs.existsSync(ICON_PATH) ? ICON_PATH : undefined,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#121418' : '#faf8f5',
    show: false,
    autoHideMenuBar: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (cfg.windowMaximized) {
    mainWindow.maximize();
  }

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.on('close', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const isMax = mainWindow.isMaximized();
    saveDesktopConfig({
      windowMaximized: isMax,
      ...(isMax ? {} : { windowBounds: mainWindow.getBounds() }),
    });
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.loadURL(`http://127.0.0.1:${activePort}`);
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    buildAppMenu();

    ipcMain.handle('desktop:get-novel-root', () => currentNovelRoot);
    ipcMain.handle('desktop:choose-novel-root', () => promptSwitchNovelRoot());
    ipcMain.handle('desktop:open-novel-folder', () => {
      if (currentNovelRoot) shell.openPath(currentNovelRoot);
    });

    const novelRoot = await resolveInitialNovelRoot();
    await startEmbeddedSyncServer(novelRoot);
    createMainWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createMainWindow();
      }
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });

  app.on('before-quit', () => {
    if (syncServer) {
      try {
        syncServer.close();
      } catch {
        // ignore
      }
      syncServer = null;
    }
  });
}
