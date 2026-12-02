// MyIsland — Windows 桌面灵动岛工具
// 主进程：置顶透明窗口、点击穿透、托盘、拖动贴顶、全局快捷键
'use strict';

const { app, BrowserWindow, Tray, Menu, ipcMain, screen, globalShortcut, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');

const IS_SMOKE = process.argv.includes('--smoke');
const IS_SHOT = process.argv.includes('--shot');

const WIN_W = 800;
const WIN_H = 560;
const DOCK_TOP_TOLERANCE = 14; // 松手时距屏幕顶部多近算“贴顶”

let win = null;
let tray = null;
let docked = true; // 贴顶胶囊 / 悬浮玻璃

function workArea() {
  return screen.getPrimaryDisplay().workArea;
}

function dockPosition() {
  const wa = workArea();
  return {
    x: Math.round(wa.x + (wa.width - WIN_W) / 2),
    y: wa.y,
  };
}

function createWindow() {
  const wa = workArea();
  const pos = dockPosition();

  win = new BrowserWindow({
    width: WIN_W,
    height: WIN_H,
    x: pos.x,
    y: pos.y,
    frame: false,
    transparent: true,
    resizable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    hasShadow: false,
    fullscreenable: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });

  win.setAlwaysOnTop(true, 'screen-saver');
  win.setMenuBarVisibility(false);

  // 初始全穿透，由渲染层告知命中区域后解除
  win.setIgnoreMouseEvents(true, { forward: true });

  const query = {};
  if (process.env.ISLAND_VIEW) query.view = process.env.ISLAND_VIEW;
  if (process.env.ISLAND_STATE) query.state = process.env.ISLAND_STATE;
  win.loadFile(path.join(__dirname, 'renderer', 'index-bundle.html'), { query });

  win.webContents.on('will-navigate', (e) => e.preventDefault());

  win.once('ready-to-show', () => {
    if (!IS_SMOKE) win.showInactive();
  });

  win.on('blur', () => {
    if (win && !win.isDestroyed()) win.webContents.send('island:blur');
  });

  if (IS_SMOKE) {
    win.webContents.on('console-message', (_e, level, message) => {
      console.log('[renderer]', message);
    });
    win.webContents.on('did-fail-load', (_e, code, desc) => {
      console.log('DID_FAIL_LOAD', code, desc);
    });
    win.webContents.on('render-process-gone', (_e, details) => {
      console.log('RENDER_PROCESS_GONE', JSON.stringify(details));
    });
    win.webContents.once('did-finish-load', () => {
      console.log('DID_FINISH_LOAD');
      setTimeout(() => {
        console.log('SMOKE_OK');
        app.exit(0);
      }, 1200);
    });
    setTimeout(() => {
      console.log('SMOKE_WATCHDOG timed out');
      app.exit(2);
    }, 20000);
  }

  if (IS_SHOT) {
    win.webContents.once('did-finish-load', () => {
      setTimeout(async () => {
        try {
          const img = await win.webContents.capturePage();
          fs.writeFileSync(path.join(__dirname, 'screenshot.png'), img.toPNG());
          console.log('SHOT_OK');
        } catch (err) {
          console.error('SHOT_FAIL', err);
        }
        app.exit(0);
      }, 2200);
    });
  }
}

function createTray() {
  const iconPath = path.join(__dirname, 'renderer', 'assets', 'tray.png');
  let icon = nativeImage.createEmpty();
  if (fs.existsSync(iconPath)) {
    icon = nativeImage.createFromPath(iconPath);
  }
  tray = new Tray(icon.resize({ width: 16, height: 16 }));
  tray.setToolTip('MyIsland 灵动岛');
  const menu = Menu.buildFromTemplate([
    {
      label: '显示 / 隐藏 (Ctrl+Alt+I)',
      click: () => toggleWindow(),
    },
    {
      label: '打开面板',
      click: () => {
        showWindow();
        win && win.webContents.send('island:open-panel');
      },
    },
    { type: 'separator' },
    {
      label: '重置位置（贴顶居中）',
      click: () => {
        docked = true;
        win && win.setPosition(dockPosition().x, dockPosition().y);
        win && win.webContents.send('island:docked', true);
      },
    },
    { type: 'separator' },
    { label: '退出', click: () => app.quit() },
  ]);
  tray.setContextMenu(menu);
  tray.on('click', () => toggleWindow());
}

function showWindow() {
  if (!win) return;
  if (!win.isVisible()) {
    win.showInactive();
  }
  win.focus();
}

function toggleWindow() {
  if (!win) return;
  if (win.isVisible()) win.hide();
  else showWindow();
}

/* ---------------- IPC ---------------- */

ipcMain.on('island:set-ignore', (e, ignore) => {
  if (win && !win.isDestroyed()) {
    win.setIgnoreMouseEvents(!!ignore, { forward: true });
  }
});

// 渲染层拖动胶囊：delta 增量移动窗口
ipcMain.on('island:drag-move', (e, dx, dy) => {
  if (!win || win.isDestroyed()) return;
  const [x, y] = win.getPosition();
  win.setPosition(Math.round(x + dx), Math.round(y + dy));
});

ipcMain.on('island:drag-end', (e, wantDock) => {
  if (!win || win.isDestroyed()) return;
  const wa = workArea();
  const [x, y] = win.getPosition();
  // 松手位置靠近屏幕顶部中央 → 贴顶；否则保持悬浮
  const nearTop = y <= wa.y + DOCK_TOP_TOLERANCE;
  const nearCenterX = Math.abs(x + WIN_W / 2 - (wa.x + wa.width / 2)) <= wa.width * 0.35;
  docked = nearTop && nearCenterX && wantDock !== false;
  if (docked) {
    const p = dockPosition();
    win.setPosition(p.x, p.y);
  }
  win.webContents.send('island:docked', docked);
});

ipcMain.on('island:reset', () => {
  if (!win || win.isDestroyed()) return;
  docked = true;
  const p = dockPosition();
  win.setPosition(p.x, p.y);
  win.webContents.send('island:docked', true);
});

ipcMain.on('island:hide', () => win && win.hide());
ipcMain.on('island:quit', () => app.quit());

/* ---------------- App ---------------- */

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => showWindow());

  app.whenReady().then(() => {
    console.log('APP_READY');
    createWindow();
    createTray();

    const ok = globalShortcut.register('Control+Alt+I', () => toggleWindow());
    if (!ok) console.warn('Ctrl+Alt+I 注册失败（可能被占用）');

    app.on('activate', () => showWindow());
  });

  app.on('will-quit', () => globalShortcut.unregisterAll());

  app.on('window-all-closed', () => app.quit());
}
