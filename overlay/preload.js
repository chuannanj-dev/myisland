const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('islandOverlay', {
  // 宿主状态推送：{ items, pending, foreground, cfg, modules }
  onState: (cb) => ipcRenderer.on('state', (_e, payload) => cb(payload)),
  // 可点击区域（胶囊/面板/气泡矩形）→ 主进程只在这些矩形接收鼠标
  setHit: (rects) => ipcRenderer.send('set-hit', rects),
  hover: (on) => ipcRenderer.send('hover', !!on),
  activate: () => ipcRenderer.send('activate'),
  reset: () => ipcRenderer.send('reset'),
  dragStart: () => ipcRenderer.send('drag-start'),
  dragEnd: () => ipcRenderer.send('drag-end'),
  // 气泡决定（审批 allowed-once/rejected；提问 answers 数组；或 delegate）
  answer: (payload) => ipcRenderer.send('answer', payload),
  // 气泡输入框需要键盘 → 临时允许窗口聚焦
  keyboard: (on) => ipcRenderer.send('keyboard', !!on),
})
