// MyIsland 浮层：置顶透明 Electron 窗口，400ms 轮询宿主状态文件渲染胶囊。
// 复用 DSH 安装目录里的 Electron 运行时（宿主插件负责镜像到 myisland-runtime）。
// 窗口默认不抢焦点、只让「胶囊/面板/气泡」矩形接收鼠标，其余全部穿透。
'use strict'

const { app, BrowserWindow, screen, ipcMain } = require('electron')
const path = require('path')
const fs = require('fs')
const os = require('os')
const { execFile, spawn } = require('child_process')

const DSH_HOME = process.env.DSH_HOME || path.join(os.homedir(), '.dsh')
const STATE_FILE = path.join(DSH_HOME, 'myisland-state.json')
const POS_FILE = path.join(DSH_HOME, 'myisland-pos.json')
const ANSWERS_FILE = path.join(DSH_HOME, 'myisland-answers.json')
const FOREGROUND_FILE = path.join(DSH_HOME, 'myisland-foreground.json')
const LOG_FILE = path.join(DSH_HOME, 'myisland-overlay.log')
const LOCK_FILE = path.join(DSH_HOME, 'myisland-overlay.lock')
const DEAD_MS = 30000
const QUIT_AFTER_STALE = 300000

function log(msg) {
  try { fs.appendFileSync(LOG_FILE, `${new Date().toISOString()} [${process.pid}] ${msg}\n`) } catch {}
}
process.on('uncaughtException', (e) => log('fatal: ' + ((e && e.stack) || e)))

app.disableHardwareAcceleration() // 透明窗口在部分显卡驱动上会闪

// ── 单实例锁（版本感知：新版浮层接管旧版） ──
const VERSION = (() => { try { return require('../package.json').version } catch { return '0.0.0' } })()
function pidAlive(pid) {
  if (!Number.isFinite(pid) || pid <= 0) return false
  try { process.kill(pid, 0); return true } catch (err) { return !!(err && err.code === 'EPERM') }
}
function acquireLock() {
  try {
    const o = JSON.parse(fs.readFileSync(LOCK_FILE, 'utf8'))
    if (o && Number.isFinite(o.pid) && o.pid !== process.pid && pidAlive(o.pid)) {
      if (o.version === VERSION) { log('another instance is serving, exiting'); return false }
      log('taking over from v' + o.version + ' (pid ' + o.pid + ')')
      try { execFile('taskkill', ['/PID', String(o.pid), '/T', '/F'], () => {}) } catch {}
    }
  } catch {}
  try {
    fs.mkdirSync(DSH_HOME, { recursive: true })
    fs.writeFileSync(LOCK_FILE, JSON.stringify({ pid: process.pid, version: VERSION, at: Date.now() }), 'utf8')
  } catch {}
  return true
}
function releaseLock() {
  try {
    const cur = JSON.parse(fs.readFileSync(LOCK_FILE, 'utf8'))
    if (cur && cur.pid === process.pid) fs.unlinkSync(LOCK_FILE)
  } catch {}
}
if (!acquireLock()) app.exit(0)

// ── 窗口常量 ──
const WIN_W = 800
const WIN_H = 560
const DEFAULTS = { ui: { scale: 1, position: 'top-center', showWhen: 'always', hideFullscreen: true } }

let win = null
let cfg = DEFAULTS
let last = ''
let dragOrigin = null
let dragTimer = null
let watchProc = null
let hiddenByFs = false
let dshForeground = false
let hoverActive = false
let keyboardFocus = false
let hitRects = []
let lastInteractive = false

function cfgOf(st) { return (st && st.cfg && st.cfg.ui) ? st.cfg : DEFAULTS }

function place() {
  const wa = screen.getPrimaryDisplay().workArea
  try {
    if (cfg.ui.position === 'custom') {
      const p = JSON.parse(fs.readFileSync(POS_FILE, 'utf8'))
      if (Number.isFinite(p.x) && Number.isFinite(p.y)) return { x: Math.round(p.x), y: Math.round(p.y) }
    }
  } catch {}
  const y = wa.y
  if (cfg.ui.position === 'top-right') return { x: wa.x + wa.width - WIN_W, y }
  return { x: Math.round(wa.x + (wa.width - WIN_W) / 2), y }
}

function create() {
  const pos = place()
  win = new BrowserWindow({
    width: WIN_W,
    height: WIN_H,
    x: pos.x,
    y: pos.y,
    frame: false,
    transparent: true,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    focusable: false,
    hasShadow: false,
    alwaysOnTop: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false,
    },
  })
  win.setAlwaysOnTop(true, 'screen-saver')
  win.setIgnoreMouseEvents(true, { forward: true })
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index-bundle.html'))
  win.once('ready-to-show', () => win.showInactive())

  // 首帧会丢：tick 在页面加载完成前 send 的 state 会被丢弃；加载完成清 last 重发
  win.webContents.on('did-finish-load', () => { last = '' })

  let reloads = 0
  win.webContents.on('render-process-gone', (_e, d) => {
    log('render-process-gone: ' + JSON.stringify(d))
    if (reloads++ < 2) setTimeout(() => { try { win.reload() } catch {} }, 1000)
    else { log('quit: renderer keeps dying'); app.quit() }
  })
  win.on('closed', () => { log('window closed'); app.quit() })
  win.on('blur', () => {
    if (!keyboardFocus) return
    keyboardFocus = false
    try { win.setFocusable(false) } catch {}
  })

  // 别的置顶窗口偶尔会把我们压下去，定期重新抬一次
  setInterval(() => {
    try {
      if (!win.isDestroyed() && win.isVisible()) win.setAlwaysOnTop(true, 'screen-saver')
    } catch {}
  }, 2000)
}

// ── 前台 / 全屏监视（常驻 watch.ps1） ──
function watch() {
  try {
    watchProc = spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'watch.ps1')], { windowsHide: true })
    let buf = ''
    watchProc.stdout.on('data', (d) => {
      buf += String(d)
      const lines = buf.split(/\r?\n/)
      buf = lines.pop() || ''
      for (const line of lines) {
        const [fg, full] = line.trim().split(' ').map((v) => v === '1')
        if (fg === undefined || full === undefined) continue
        dshForeground = fg
        hiddenByFs = full
        writeForeground(dshForeground)
        decideVisibility()
      }
    })
    watchProc.on('error', (e) => { log('watch error: ' + ((e && e.message) || e)); watchProc = null })
    watchProc.on('exit', () => {
      log('watch exited')
      watchProc = null
      hiddenByFs = false
      decideVisibility()
      setTimeout(() => { if (!watchProc) watch() }, 5000)
    })
  } catch (err) { log('watch spawn failed: ' + ((err && err.message) || err)) }
}

// 点击胶囊 → 让常驻 watch.ps1 抢前台（走 stdin，省掉每次冷启动 PowerShell）
function activate() {
  try {
    if (watchProc && watchProc.stdin && !watchProc.stdin.destroyed) watchProc.stdin.write('activate\n')
    else execFile('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'activate.ps1')], () => {})
  } catch {}
}

// ── 可见性 ──
let staleSince = 0
function decideVisibility() {
  try {
    if (!win || win.isDestroyed()) return
    const wantHide = staleSince !== 0
      || (cfg.ui.hideFullscreen && hiddenByFs)
      || (cfg.ui.showWhen === 'background' && dshForeground)
    if (wantHide) { if (win.isVisible()) win.hide() }
    else { if (!win.isVisible()) win.showInactive() }
    writeForeground(dshForeground)
  } catch {}
}

// ── 状态轮询 ──
function tick() {
  let raw = ''
  try { raw = fs.readFileSync(STATE_FILE, 'utf8') } catch { return }
  let st = null
  try { st = JSON.parse(raw) } catch { return }
  if (!st || !st.at) return

  const age = Date.now() - Number(st.at)
  if (age <= DEAD_MS) {
    if (staleSince) { staleSince = 0; log('stale: heartbeat back'); decideVisibility() }
  } else {
    if (!staleSince) { staleSince = Date.now(); log('stale: heartbeat lost, hiding'); decideVisibility() }
    if (Date.now() - staleSince > QUIT_AFTER_STALE) { log('quit: host heartbeat gone for 5min'); app.quit() }
    return
  }

  const nextCfg = cfgOf(st)
  if (JSON.stringify(nextCfg) !== JSON.stringify(cfg)) {
    cfg = nextCfg
    const pos = place()
    try { win.setPosition(pos.x, pos.y) } catch {}
  }
  decideVisibility()

  const items = Array.isArray(st.items) ? st.items : []
  const pending = Array.isArray(st.pending) ? st.pending : []
  const body = JSON.stringify([items, pending, dshForeground, st.cfg, st.modules])
  if (body !== last) {
    last = body
    try { win.webContents.send('state', { items, pending, foreground: dshForeground, cfg: st.cfg, modules: st.modules }) } catch {}
  }
}

// ── 鼠标命中 ──
function cursorInHit() {
  try {
    if (!hitRects.length) return false
    const p = screen.getCursorScreenPoint()
    const [wx, wy] = win.getPosition()
    const x = p.x - wx
    const y = p.y - wy
    for (const r of hitRects) {
      if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return true
    }
    return false
  } catch { return false }
}

function applyIgnoreMouse() {
  try {
    if (!win || win.isDestroyed()) return
    const interactive = dragOrigin || hoverActive || cursorInHit()
    win.setIgnoreMouseEvents(!interactive, { forward: true })
  } catch {}
}

// 穿透状态下窗口收不到 mousemove，靠 16ms 轮询恢复命中
const hitPoll = setInterval(() => {
  try {
    if (!win || win.isDestroyed() || dragOrigin) return
    if (!hitRects.length) return
    const want = hoverActive || cursorInHit()
    if (want !== lastInteractive) { lastInteractive = want; applyIgnoreMouse() }
  } catch {}
}, 16)
if (hitPoll.unref) hitPoll.unref()

ipcMain.on('set-hit', (_e, rects) => {
  try {
    hitRects = Array.isArray(rects)
      ? rects.filter((r) => r && Number.isFinite(r.x) && Number.isFinite(r.y))
        .map((r) => ({ x: Number(r.x), y: Number(r.y), w: Number(r.w) || 0, h: Number(r.h) || 0 }))
      : []
    applyIgnoreMouse()
  } catch {}
})

ipcMain.on('hover', (_e, on) => {
  if (dragOrigin) return
  hoverActive = !!on
  applyIgnoreMouse()
})

// ── 键盘焦点（气泡输入框） ──
function setKeyboard(on) {
  try {
    if (!win || win.isDestroyed()) return
    const want = !!on
    if (want === keyboardFocus) {
      if (want) { win.focus(); win.webContents.focus() }
      return
    }
    keyboardFocus = want
    win.setFocusable(want)
    if (want) { win.focus(); win.webContents.focus() }
    else win.blur()
  } catch (err) { log('setKeyboard failed: ' + ((err && err.message) || err)) }
}
ipcMain.on('keyboard', (_e, on) => setKeyboard(on))

ipcMain.on('activate', () => activate())

// 重置位置：删掉自定义位置并回到顶部居中（配置里的 position 由宿主下次同步时更新）
ipcMain.on('reset', () => {
  try {
    try { fs.unlinkSync(POS_FILE) } catch {}
    const wa = screen.getPrimaryDisplay().workArea
    win.setPosition(Math.round(wa.x + (wa.width - WIN_W) / 2), wa.y)
  } catch {}
})

// ── 拖拽：主进程 16ms 读光标位置跟手 ──
ipcMain.on('drag-start', () => {
  try {
    const c = screen.getCursorScreenPoint()
    const p = win.getPosition()
    dragOrigin = { wx: p[0], wy: p[1], cx: c.x, cy: c.y }
    clearInterval(dragTimer)
    dragTimer = setInterval(() => {
      if (!dragOrigin) { clearInterval(dragTimer); dragTimer = null; return }
      const cur = screen.getCursorScreenPoint()
      try {
        win.setPosition(
          Math.round(dragOrigin.wx + (cur.x - dragOrigin.cx)),
          Math.round(dragOrigin.wy + (cur.y - dragOrigin.cy)),
        )
      } catch {}
    }, 16)
  } catch {}
})

ipcMain.on('drag-end', () => {
  clearInterval(dragTimer)
  dragTimer = null
  try { win.setIgnoreMouseEvents(true, { forward: true }) } catch {}
  if (!dragOrigin) return
  dragOrigin = null
  try {
    const [x, y] = win.getPosition()
    const tmp = POS_FILE + '.overlay.tmp'
    fs.writeFileSync(tmp, JSON.stringify({ x, y }), 'utf8')
    fs.renameSync(tmp, POS_FILE) // 宿主 watchFile 会把位置切到 custom
  } catch {}
})

// ── 气泡决定回写 ──
let answerSeq = 0
function readHostToken() {
  try {
    const o = JSON.parse(fs.readFileSync(FOREGROUND_FILE, 'utf8'))
    return (o && typeof o === 'object' && typeof o.token === 'string') ? o.token : ''
  } catch { return '' }
}
function nextSeq(list) {
  let max = answerSeq
  for (const x of list) {
    const n = Number(x && x.seq)
    if (Number.isFinite(n) && n > max) max = n
  }
  return Math.max(Date.now(), max + 1)
}
function writeAnswer(payload) {
  try {
    if (!payload || typeof payload.id !== 'string') { log('[answer] DROP bad id'); return }
    let list = []
    try {
      const p = JSON.parse(fs.readFileSync(ANSWERS_FILE, 'utf8').replace(/^\uFEFF/, ''))
      if (Array.isArray(p)) list = p
    } catch { list = [] }
    const seq = nextSeq(list)
    list.push({
      seq,
      id: payload.id,
      action: payload.action,
      outcome: payload.outcome,
      answers: payload.answers,
      token: readHostToken(),
    })
    const tmp = ANSWERS_FILE + '.overlay.tmp'
    fs.writeFileSync(tmp, JSON.stringify(list), 'utf8')
    fs.renameSync(tmp, ANSWERS_FILE)
    log('[answer] WRITE id=' + payload.id + ' seq=' + seq)
  } catch (err) { log('[answer] FAIL ' + ((err && err.stack) || err)) }
}
ipcMain.on('answer', (_e, payload) => writeAnswer(payload))

// ── 前台 / 可见性上报（宿主据此决定气泡优先级） ──
let lastFgWrite = null
let lastVisibleWrite = null
function writeForeground(fg, force) {
  try {
    const vis = !!(win && !win.isDestroyed() && win.isVisible())
    if (!force && fg === lastFgWrite && vis === lastVisibleWrite) return
    lastFgWrite = fg
    lastVisibleWrite = vis
    const token = readHostToken()
    const tmp = FOREGROUND_FILE + '.overlay.tmp'
    fs.writeFileSync(tmp, JSON.stringify({ fg: !!fg, visible: vis, token }), 'utf8')
    fs.renameSync(tmp, FOREGROUND_FILE)
  } catch {}
}

app.whenReady().then(() => {
  log('start v' + VERSION)
  create()
  tick()
  setInterval(tick, 400)
  watch()
  writeForeground(dshForeground, true)
  setInterval(() => writeForeground(dshForeground, true), 5000)
  setInterval(() => log('alive'), 60000)
})

process.on('exit', (code) => { releaseLock(); log('exit code=' + code) })
app.on('before-quit', () => {
  releaseLock()
  try { if (watchProc) watchProc.kill() } catch {}
})
