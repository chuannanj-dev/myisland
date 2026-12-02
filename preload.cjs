// preload：向渲染层暴露最小化、白名单的桌面能力
'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('islandAPI', {
  // 点击穿透控制：ignore=true 时鼠标穿透窗口直达桌面
  setIgnore: (ignore) => ipcRenderer.send('island:set-ignore', ignore),
  // 拖动胶囊（增量）
  dragMove: (dx, dy) => ipcRenderer.send('island:drag-move', dx, dy),
  dragEnd: (wantDock) => ipcRenderer.send('island:drag-end', wantDock),
  hide: () => ipcRenderer.send('island:hide'),
  quit: () => ipcRenderer.send('island:quit'),
  reset: () => ipcRenderer.send('island:reset'),
  // 订阅主进程事件
  on: (channel, cb) => {
    const allowed = ['island:blur', 'island:docked', 'island:open-panel'];
    if (!allowed.includes(channel)) return;
    const listener = (_e, ...args) => cb(...args);
    ipcRenderer.on(channel, listener);
    return () => ipcRenderer.removeListener(channel, listener);
  },
});
