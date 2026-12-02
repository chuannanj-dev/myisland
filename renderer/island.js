// MyIsland 灵动岛 — 渲染层核心
// 胶囊状态机 + 弹簧动画 + 媒体/番茄钟/通知 + DSH 状态适配（三种模式：
// overlay = DSH 插件浮层 / desktop = 独立 Electron 桌面版 / demo = 浏览器演示）
import { Mascot } from './mascot.js';
import { Dsi } from './dsi.js';
import { ExtTabs } from './tabs.js';

const API = window.islandAPI || null;
const OVL = window.islandOverlay || null;
const isOverlay = !!OVL;
const isDesktop = !!API;

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const pad2 = (n) => String(n).padStart(2, '0');
const fmt = (s) => `${Math.floor(s / 60)}:${pad2(Math.floor(s % 60))}`;

/* ================= 弹簧 ================= */
function makeSpring(target = 0, { k = 240, c = 19 } = {}) {
  let x = target, v = 0;
  return {
    target,
    set(t) { this.target = t; },
    snap(t) { this.target = t; x = t; v = 0; },
    step(dt) {
      const a = (this.target - x) * k - v * c;
      v += a * dt;
      x += v * dt;
      if (Math.abs(this.target - x) < 0.05 && Math.abs(v) < 0.05) { x = this.target; v = 0; }
    },
    get value() { return x; },
  };
}

/* ================= 数据 ================= */
const TRACKS = [
  {
    name: '海风与你', artist: '岛民乐队', emoji: '🌊', dur: 225,
    art: ['#38b6ff', '#7de0c4', '#1b6da8'], accent: '#38b6ff',
    lyric: [
      [0, '♪ 海风把晚霞吹进窗'], [12, '♪ 你的名字写在浪花上'], [28, '♪ 沿着海岸线慢慢走'],
      [45, '♪ 我们的岛在发光'], [62, '♪ 汽水冒着星星的泡'], [80, '♪ 夕阳把影子拉得好长'],
      [100, '♪ 如果明天会起风'], [118, '♪ 就让它带我们去远方'], [140, '♪ 海风与你 一整个夏天'],
      [165, '♪ 浪花踩着拍子歌唱'], [185, '♪ 把时间调成慢放'], [205, '♪ 这一刻永不会散场'],
    ],
  },
  {
    name: '像素心跳', artist: '8bit 少年', emoji: '🕹️', dur: 195,
    art: ['#8b5cf6', '#f472b6', '#312e81'], accent: '#a78bfa',
    lyric: [
      [0, '♪ 开机音效 咚的一声'], [15, '♪ 像素世界开始转动'], [32, '♪ 你的影子越过屏幕'],
      [50, '♪ 心跳跟着节拍加速'], [70, '♪ 存档点就在你身边'], [95, '♪ 一命通关 不留遗憾'],
      [120, '♪ 八位旋律循环播放'], [145, '♪ 像素心跳 为你跳动'], [170, '♪ GAME OVER 也不散场'],
    ],
  },
  {
    name: '星轨漫游', artist: '云野', emoji: '🌌', dur: 250,
    art: ['#1e3a8a', '#6366f1', '#0f172a'], accent: '#818cf8',
    lyric: [
      [0, '♪ 关掉城市的灯'], [14, '♪ 抬头是整片银河'], [32, '♪ 我们沿着星轨漫游'],
      [52, '♪ 路过每一颗沉默的星球'], [74, '♪ 流星划过的时候'], [96, '♪ 悄悄许下同一个愿望'],
      [122, '♪ 如果宇宙有尽头'], [146, '♪ 就把它叫作故乡'], [172, '♪ 星轨漫游 不回头的旅程'],
      [200, '♪ 你的光是我的导航'], [228, '♪ 就这样一直走'],
    ],
  },
];

const NOTIFY_POOL = [
  { emoji: '💬', title: '微信', body: '妈妈：记得吃晚饭哦' },
  { emoji: '📧', title: '邮件', body: '您有一封来自 GitHub 的星标通知' },
  { emoji: '🎵', title: 'MyIsland', body: '播放列表已切换到《星轨漫游》' },
  { emoji: '⏰', title: '提醒', body: '番茄钟结束啦，起来活动一下吧' },
  { emoji: '💻', title: 'Windows', body: '系统更新已准备好，等待重启' },
  { emoji: '🍜', title: '外卖', body: '您的外卖已到楼下，请尽快取餐' },
  { emoji: '📅', title: '日程', body: '明天 10:00 与产品组的评审会议' },
];

/* ================= 全局状态 ================= */
const state = {
  view: 'idle',            // idle | media | timer | banner
  panelOpen: false,
  panelTab: 'home',
  hover: false,
  media: { idx: 0, playing: false, pos: 0, vol: 70 },
  pomo: { mode: 'focus', work: 1500, brk: 300, remain: 1500, running: false },
  notifications: [],
  bannerTimer: null,
  docked: true,
  dragging: false,
  dragMoved: false,
};

const DIMS = {
  idle:   { w: 150, h: 40 },
  hover:  { w: 172, h: 44 },
  media:  { w: 330, h: 48 },
  timer:  { w: 214, h: 48 },
  banner: { w: 322, h: 52 },
  'dsh-thinking': { w: 300, h: 52 },
  'dsh-tool': { w: 260, h: 48 },
  'dsh-pending-approval': { w: 300, h: 52 },
  'dsh-approval': { w: 280, h: 52 },
  'dsh-pending-ask': { w: 280, h: 52 },
  'dsh-pending-custom': { w: 300, h: 52 },
  'dsh-ask': { w: 280, h: 52 },
  'dsh-done': { w: 240, h: 48 },
  'dsh-failed': { w: 300, h: 52 },
};

const springs = {
  w: makeSpring(DIMS.idle.w, { k: 300, c: 21 }),
  h: makeSpring(DIMS.idle.h, { k: 300, c: 21 }),
};

/* ================= DOM ================= */
const els = {
  pill: $('pill'), camera: $('camera'), panel: $('panel'), bubble: $('bubble'),
  viewIdle: $('viewIdle'), viewMedia: $('viewMedia'), viewTimer: $('viewTimer'),
  viewBanner: $('viewBanner'), viewDsh: $('viewDsh'),
  pillTime: $('pillTime'), pillDate: $('pillDate'),
  homeClock: $('homeClock'), homeDate: $('homeDate'), homeMood: $('homeMood'),
  pillTimer: $('pillTimer'), miniRing: $('miniRing'),
  bannerEmoji: $('bannerEmoji'), bannerTitle: $('bannerTitle'), bannerBody: $('bannerBody'),
  miniArt: $('miniArt'), miniArtEmoji: $('miniArtEmoji'), miniTitle: $('miniTitle'), miniViz: $('miniViz'),
  mediaArt: $('mediaArt'), artEmoji: $('artEmoji'), mediaTitle: $('mediaTitle'),
  mediaArtist: $('mediaArtist'), mediaLyric: $('mediaLyric'),
  viz: $('viz'), progressBar: $('progressBar'), progressFill: $('progressFill'),
  tCur: $('tCur'), tDur: $('tDur'),
  btnPrev: $('btnPrev'), btnPlay: $('btnPlay'), btnNext: $('btnNext'),
  volSlider: $('volSlider'), volIcon: $('volIcon'),
  trackList: $('trackList'),
  pomoMascot: $('pomoMascot'), pomoTime: $('pomoTime'), pomoMode: $('pomoMode'), pomoRing: $('pomoRing'),
  pomoStart: $('pomoStart'), pomoReset: $('pomoReset'),
  notifyList: $('notifyList'), notifyEmpty: $('notifyEmpty'), notifyBadge: $('notifyBadge'), notifyClear: $('notifyClear'),
  btnStartPomo: $('btnStartPomo'), btnTestNotify: $('btnTestNotify'),
  btnActivate: $('btnActivate'), btnActivate2: $('btnActivate2'),
  tgGlass: $('tgGlass'), tgDark: $('tgDark'), tgDock: $('tgDock'),
  btnResetPos: $('btnResetPos'), btnHide: $('btnHide'), btnQuit: $('btnQuit'),
  hud: $('hud'), hudText: $('hudText'), hudBar: $('hudBar'),
  confetti: $('confetti'),
};

const mascots = {
  pill: new Mascot($('pillMascot'), { size: 26 }),
  home: new Mascot($('homeMascot'), { size: 118 }),
  timer: new Mascot($('timerMascot'), { size: 26 }),
  pomo: new Mascot($('pomoMascot'), { size: 76 }),
};

let activeMood = 'idle';
function setMood(mood) {
  if (mood === activeMood) return;
  activeMood = mood;
  mascots.home.setMood(mood);
  mascots.pomo.setMood(mood);
  els.homeMood.textContent = mascots.home.moodCopy;
}

/* ================= DSH 状态适配 ================= */
let dsi = null;
let extTabs = null;
function dshMoodFor(top) {
  if (!top) return null
  switch (top.kind) {
    case 'done': return 'happy'
    case 'failed': return 'sad'
    case 'pending-approval':
    case 'approval':
    case 'pending-ask':
    case 'ask':
    case 'pending-custom':
    case 'custom': return 'question'
    case 'thinking':
    case 'tool': return 'focus'
    default: return null
  }
}
function syncDshMood() {
  if (!dsi) return
  const m = dshMoodFor(dsi.top)
  if (m) setMood(m)
  else if (!state.pomo.running) setMood('idle')
}

/* ================= 视图切换 ================= */
function currentDim() {
  if (state.view === 'banner') return DIMS.banner;
  if (state.view === 'dsh' && dsi && dsi.top) return DIMS['dsh-' + dsi.top.kind] || DIMS['dsh-thinking'];
  if (state.view === 'media') return DIMS.media;
  if (state.view === 'timer') return DIMS.timer;
  return state.hover ? DIMS.hover : DIMS.idle;
}

function applyView() {
  const v = state.view;
  els.viewIdle.classList.toggle('active', v === 'idle');
  els.viewMedia.classList.toggle('active', v === 'media');
  els.viewTimer.classList.toggle('active', v === 'timer');
  els.viewBanner.classList.toggle('active', v === 'banner');
  els.viewDsh.classList.toggle('active', v === 'dsh');
}

function refreshDimTarget() {
  const d = currentDim();
  springs.w.set(d.w);
  springs.h.set(d.h);
}

/* ================= 渲染循环 ================= */
let lastT = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;

  springs.w.step(dt);
  springs.h.step(dt);

  const w = springs.w.value;
  const h = springs.h.value;
  const r = h / 2;
  els.pill.style.width = w + 'px';
  els.pill.style.height = h + 'px';
  els.pill.style.borderRadius = r + 'px';
  // 摄像头大小随胶囊
  const cam = clamp(8 + (h - 40) * 0.35, 7, 12);
  els.camera.style.width = cam + 'px';
  els.camera.style.height = cam + 'px';
  els.camera.style.marginTop = -cam / 2 + 'px';

  // 面板贴胶囊底部；气泡插在胶囊与面板之间
  const bubbleVisible = els.bubble && els.bubble.style.display !== 'none';
  if (bubbleVisible) els.bubble.style.top = (h + 12) + 'px';
  const bubbleH = bubbleVisible ? Math.ceil(els.bubble.getBoundingClientRect().height) : 0;
  els.panel.style.top = (h + 14 + (bubbleVisible ? bubbleH + 10 : 0)) + 'px';

  // 瞳孔跟随
  if (lastMouse) {
    for (const m of Object.values(mascots)) m.lookAt(lastMouse.x, lastMouse.y);
  }

  // 命中区域
  updateHitRegion();
  requestAnimationFrame(frame);
}

/* ================= 点击穿透 ================= */
let lastMouse = null;
let lastIgnore = null;
let lastRectsJson = '';
function pillRect() {
  return els.pill.getBoundingClientRect();
}
function updateHitRegion() {
  if (isDesktop) {
    const r = pillRect();
    let rect = { left: r.left - 8, top: r.top - 8, right: r.right + 8, bottom: r.bottom + 8 };
    if (state.panelOpen) {
      const p = els.panel.getBoundingClientRect();
      rect = {
        left: Math.min(rect.left, p.left),
        top: Math.min(rect.top, p.top),
        right: Math.max(rect.right, p.right),
        bottom: Math.max(rect.bottom, p.bottom),
      };
    }
    const inside = lastMouse &&
      lastMouse.x >= rect.left && lastMouse.x <= rect.right &&
      lastMouse.y >= rect.top && lastMouse.y <= rect.bottom;
    const ignore = !inside;
    if (ignore !== lastIgnore) {
      lastIgnore = ignore;
      API.setIgnore(ignore);
    }
    return;
  }
  if (isOverlay) reportOverlayRects();
}

// 浮层模式：把胶囊/面板/气泡的矩形上报给主进程，只有这些矩形接收鼠标
function reportOverlayRects() {
  const rects = [];
  const push = (el, pad = 0) => {
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return;
    rects.push({ x: Math.round(r.left - pad), y: Math.round(r.top - pad), w: Math.round(r.width + pad * 2), h: Math.round(r.height + pad * 2) });
  };
  push(els.pill, 8);
  if (state.panelOpen) push(els.panel);
  const b = els.bubble;
  if (b && b.style.display !== 'none') push(b);
  const json = JSON.stringify(rects);
  if (json !== lastRectsJson) {
    lastRectsJson = json;
    OVL.setHit(rects);
  }
}

window.addEventListener('mousemove', (e) => {
  lastMouse = { x: e.clientX, y: e.clientY };
});

/* ================= 面板 ================= */
function openPanel(tab) {
  if (tab) switchTab(tab);
  state.panelOpen = true;
  els.panel.classList.add('open');
}
function closePanel() {
  if (!state.panelOpen) return;
  state.panelOpen = false;
  els.panel.classList.remove('open');
}
function togglePanel() {
  state.panelOpen ? closePanel() : openPanel();
}
function switchTab(tab) {
  state.panelTab = tab;
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === tab));
  document.querySelectorAll('.sec').forEach((s) => s.classList.toggle('active', s.id === 'sec-' + tab));
  if (extTabs && tab.startsWith('ext_')) extTabs.onShow(tab.slice(4));
}
// 事件委托：静态页签与动态插件页签共用
document.querySelector('.tabs').addEventListener('click', (e) => {
  const t = e.target.closest('.tab');
  if (t && t.dataset.tab) switchTab(t.dataset.tab);
});

/* 胶囊点击 / 拖动 */
els.pill.addEventListener('mousedown', (e) => {
  if (e.button !== 0) return;
  state.dragging = true;
  state.dragMoved = false;
  if (isOverlay) OVL.dragStart();
});
window.addEventListener('mousemove', (e) => {
  if (!state.dragging) return;
  const dx = e.movementX || 0;
  const dy = e.movementY || 0;
  if (dx || dy) {
    state.dragMoved = true;
    if (isDesktop) API.dragMove(dx, dy);
    // overlay 模式主进程自己轮询光标跟手
  }
});
window.addEventListener('mouseup', () => {
  if (!state.dragging) return;
  state.dragging = false;
  if (isOverlay) OVL.dragEnd();
  if (isDesktop) API.dragEnd(true);
  if (!state.dragMoved) togglePanel();
  state.dragMoved = false;
});

els.pill.addEventListener('mouseenter', () => {
  state.hover = true;
  refreshDimTarget();
  if (isOverlay) OVL.hover(true);
});
els.pill.addEventListener('mouseleave', () => {
  state.hover = false;
  refreshDimTarget();
  if (isOverlay) OVL.hover(false);
});

// 点击面板外部（如选项卡切换后失焦）由 blur 收起
if (isDesktop) {
  API.on('island:blur', () => closePanel());
  API.on('island:docked', (docked) => {
    state.docked = docked;
    els.tgDock.checked = docked;
  });
  API.on('island:open-panel', () => openPanel());
}

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closePanel();
});

// 滚轮音量（在面板内滚动时保留列表滚动）
window.addEventListener('wheel', (e) => {
  if (e.deltaY === 0) return;
  if (els.panel.contains(e.target)) return;
  const d = e.deltaY > 0 ? -4 : 4;
  setVolume(state.media.vol + d);
  e.preventDefault();
}, { passive: false });

/* ================= 时钟 ================= */
const WEEK = ['日', '一', '二', '三', '四', '五', '六'];
function tickClock() {
  const now = new Date();
  const hm = `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
  els.pillTime.textContent = hm;
  els.homeClock.textContent = hm;
  const dateStr = `${now.getMonth() + 1}月${now.getDate()}日 周${WEEK[now.getDay()]}`;
  els.pillDate.textContent = dateStr;
  els.homeDate.textContent = dateStr + ' · ' + now.getFullYear() + '年';
}
tickClock();
setInterval(tickClock, 1000);

/* ================= 媒体 ================= */
function track() { return TRACKS[state.media.idx]; }

function applyTrack() {
  const t = track();
  const [c1, c2, c3] = t.art;
  document.documentElement.style.setProperty('--accent', t.accent);
  els.miniArt.style.background = `linear-gradient(135deg, ${c1}, ${c2} 60%, ${c3})`;
  els.mediaArt.style.background = `linear-gradient(135deg, ${c1}, ${c2} 60%, ${c3})`;
  els.artEmoji.textContent = t.emoji;
  els.miniArtEmoji.textContent = t.emoji;
  setMarquee(els.mediaTitle, t.name);
  setMarquee(els.miniTitle, t.name);
  els.mediaArtist.textContent = t.artist;
  els.tDur.textContent = fmt(t.dur);
  renderTrackList();
}

function setMarquee(el, text) {
  el.classList.remove('marquee');
  el.innerHTML = '';
  if (text.length <= 9) {
    el.textContent = text;
    return;
  }
  const span = document.createElement('span');
  span.textContent = text + '　　';
  el.appendChild(span);
  el.appendChild(span.cloneNode(true));
  el.classList.add('marquee');
}

function renderTrackList() {
  els.trackList.innerHTML = '';
  TRACKS.forEach((t, i) => {
    const div = document.createElement('div');
    div.className = 'track' + (i === state.media.idx ? ' playing' : '');
    div.innerHTML = `
      <div class="t-art" style="background:linear-gradient(135deg,${t.art[0]},${t.art[1]})">${t.emoji}</div>
      <div class="t-meta">
        <div class="t-name">${t.name}</div>
        <div class="t-sub">${t.artist} · ${fmt(t.dur)}</div>
      </div>
      <div class="t-eq">${i === state.media.idx ? '♪' : ''}</div>`;
    div.addEventListener('click', () => { state.media.idx = i; state.media.pos = 0; state.media.playing = true; applyTrack(); updateMediaUI(); });
    els.trackList.appendChild(div);
  });
}

function updateLyric() {
  const t = track();
  let line = '♪ 前奏中…';
  for (const [time, text] of t.lyric) {
    if (state.media.pos >= time) line = text;
  }
  els.mediaLyric.textContent = line;
}

function vizHeights() {
  const bars = els.viz.children;
  const t = performance.now() / 1000;
  for (let i = 0; i < bars.length; i++) {
    const n = Math.sin(i * 0.62 + t * 2.2) * 0.45
      + Math.sin(i * 0.31 + t * 3.7) * 0.3
      + Math.sin(i * 0.9 - t * 1.4) * 0.25;
    const base = 0.5 + 0.5 * n; // 0..1
    const amp = (state.media.playing ? state.media.vol / 100 : 0.15);
    bars[i].style.height = clamp(base * 100 * amp, 4, 100) + '%';
  }
}

function updateMediaUI() {
  const t = track();
  els.btnPlay.textContent = state.media.playing ? '⏸' : '▶';
  els.progressFill.style.width = (state.media.pos / t.dur) * 100 + '%';
  els.tCur.textContent = fmt(state.media.pos);
  els.viz.classList.toggle('paused', !state.media.playing);
  els.volSlider.value = state.media.vol;
  els.volIcon.textContent = state.media.vol === 0 ? '🔇' : state.media.vol > 60 ? '🔊' : '🔉';
}

setInterval(() => {
  if (state.media.playing) {
    state.media.pos += 0.25;
    if (state.media.pos >= track().dur) {
      state.media.idx = (state.media.idx + 1) % TRACKS.length;
      state.media.pos = 0;
      applyTrack();
    }
    updateMediaUI();
    updateLyric();
  }
  vizHeights();
}, 250);

els.btnPlay.addEventListener('click', () => {
  state.media.playing = !state.media.playing;
  updateMediaUI();
  refreshStateView();
});
els.btnPrev.addEventListener('click', () => {
  state.media.idx = (state.media.idx - 1 + TRACKS.length) % TRACKS.length;
  state.media.pos = 0;
  state.media.playing = true;
  applyTrack(); updateMediaUI(); refreshStateView();
});
els.btnNext.addEventListener('click', () => {
  state.media.idx = (state.media.idx + 1) % TRACKS.length;
  state.media.pos = 0;
  state.media.playing = true;
  applyTrack(); updateMediaUI(); refreshStateView();
});

els.progressBar.addEventListener('mousedown', (e) => {
  const seek = (ev) => {
    const r = els.progressBar.getBoundingClientRect();
    state.media.pos = clamp(((ev.clientX - r.left) / r.width) * track().dur, 0, track().dur);
    updateMediaUI(); updateLyric();
  };
  seek(e);
  const move = (ev) => seek(ev);
  const up = () => {
    window.removeEventListener('mousemove', move);
    window.removeEventListener('mouseup', up);
  };
  window.addEventListener('mousemove', move);
  window.addEventListener('mouseup', up);
});

function setVolume(v) {
  state.media.vol = clamp(Math.round(v), 0, 100);
  updateMediaUI();
  showHud(`音量 ${state.media.vol}`, state.media.vol);
}
els.volSlider.addEventListener('input', () => setVolume(+els.volSlider.value));

/* ================= 番茄钟 ================= */
const RING_C = 2 * Math.PI * 52;

function pomoTotal() { return state.pomo.mode === 'focus' ? state.pomo.work : state.pomo.brk; }

function updatePomoUI() {
  const remain = state.pomo.remain;
  const total = pomoTotal();
  els.pomoTime.textContent = fmt(remain);
  els.pillTimer.textContent = fmt(remain);
  els.pomoMode.textContent = state.pomo.running
    ? (state.pomo.mode === 'focus' ? '专注中' : '休息中')
    : (state.pomo.mode === 'focus' ? '专注' : '休息');
  els.pomoStart.textContent = state.pomo.running ? '暂停' : (remain < total ? '继续' : '开始');
  const pct = total > 0 ? remain / total : 0;
  els.pomoRing.style.strokeDashoffset = RING_C * (1 - pct);
  els.miniRing.style.background = `conic-gradient(var(--accent) ${pct * 360}deg, rgba(255,255,255,.14) 0deg)`;
  // 心情联动（DSH 状态优先）
  if (dsi && dsi.top) return;
  if (!state.pomo.running) {
    setMood('idle');
  } else if (state.pomo.mode === 'focus' && remain <= 300 && remain > 0) {
    setMood('sweat');
  } else {
    setMood(state.pomo.mode === 'focus' ? 'focus' : 'happy');
  }
}

function beep() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const play = (freq, start) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + start);
      g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + start + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + 0.5);
      o.connect(g); g.connect(ctx.destination);
      o.start(ctx.currentTime + start); o.stop(ctx.currentTime + start + 0.55);
    };
    play(880, 0); play(1174, 0.22);
    setTimeout(() => ctx.close(), 1200);
  } catch { /* 忽略音频失败 */ }
}

function celebrate() {
  setMood('happy');
  confettiBurst();
  beep();
  setTimeout(() => {
    if (!state.pomo.running) setMood('idle');
  }, 2600);
}

function pomoComplete() {
  if (state.pomo.mode === 'focus') {
    state.pomo.mode = 'break';
    state.pomo.remain = state.pomo.brk;
    state.pomo.running = true; // 自动进入休息
    pushNotification({ emoji: '🍅', title: '专注完成', body: '太棒了！休息一下吧～' });
  } else {
    state.pomo.mode = 'focus';
    state.pomo.remain = state.pomo.work;
    state.pomo.running = false;
    pushNotification({ emoji: '✅', title: '休息结束', body: '元气满满，开始新一轮专注！' });
  }
  celebrate();
  updatePomoUI();
}

setInterval(() => {
  if (!state.pomo.running) return;
  state.pomo.remain -= 1;
  if (state.pomo.remain <= 0) {
    state.pomo.remain = 0;
    pomoComplete();
  }
  updatePomoUI();
}, 1000);

els.pomoStart.addEventListener('click', () => {
  state.pomo.running = !state.pomo.running;
  updatePomoUI();
  refreshStateView();
});
els.pomoReset.addEventListener('click', () => {
  state.pomo.running = false;
  state.pomo.mode = 'focus';
  state.pomo.remain = state.pomo.work;
  setMood('idle');
  updatePomoUI();
  refreshStateView();
});
els.btnStartPomo.addEventListener('click', () => {
  state.pomo.running = true;
  updatePomoUI();
  refreshStateView();
  switchTab('pomodoro');
});
document.querySelectorAll('.chip').forEach((chip) => {
  chip.addEventListener('click', () => {
    state.pomo.work = +chip.dataset.work;
    state.pomo.brk = +chip.dataset.break;
    state.pomo.mode = 'focus';
    state.pomo.remain = state.pomo.work;
    state.pomo.running = false;
    setMood('idle');
    updatePomoUI();
    refreshStateView();
  });
});

/* ================= 通知 ================= */
function pushNotification(n) {
  const item = { ...n, time: new Date() };
  state.notifications.unshift(item);
  renderNotifications();
  if (!state.panelOpen) showBanner(item);
}

function showBanner(item) {
  els.bannerEmoji.textContent = item.emoji;
  els.bannerTitle.textContent = item.title;
  els.bannerBody.textContent = item.body;
  state.view = 'banner';
  applyView();
  refreshDimTarget();
  clearTimeout(state.bannerTimer);
  state.bannerTimer = setTimeout(() => {
    state.view = computeBaseView();
    applyView();
    refreshDimTarget();
  }, 3500);
}

function renderNotifications() {
  els.notifyBadge.textContent = state.notifications.length;
  els.notifyBadge.style.display = state.notifications.length ? 'flex' : 'none';
  els.notifyEmpty.style.display = state.notifications.length ? 'none' : 'block';
  els.notifyList.innerHTML = '';
  state.notifications.forEach((n, i) => {
    const div = document.createElement('div');
    div.className = 'notice';
    const t = n.time;
    const hh = pad2(t.getHours()), mm = pad2(t.getMinutes());
    div.innerHTML = `
      <div class="n-emoji">${n.emoji}</div>
      <div class="n-meta">
        <div class="n-title">${n.title}</div>
        <div class="n-body">${n.body}</div>
        <div class="n-time">${hh}:${mm}</div>
      </div>
      <button class="n-x" title="关闭">✕</button>`;
    div.querySelector('.n-x').addEventListener('click', () => {
      state.notifications.splice(i, 1);
      renderNotifications();
    });
    els.notifyList.appendChild(div);
  });
}

els.btnTestNotify.addEventListener('click', () => {
  const pick = NOTIFY_POOL[Math.floor(Math.random() * NOTIFY_POOL.length)];
  pushNotification(pick);
});
els.notifyClear.addEventListener('click', () => {
  state.notifications = [];
  renderNotifications();
});

/* ================= 撒花 ================= */
function confettiBurst() {
  const colors = ['#ff5f8f', '#ffb35f', '#7de0c4', '#818cf8', '#fde047', '#f9a8d4'];
  for (let i = 0; i < 26; i++) {
    const s = document.createElement('span');
    s.style.left = (20 + Math.random() * 60) + '%';
    s.style.background = colors[i % colors.length];
    s.style.animationDuration = (1.6 + Math.random() * 1.4) + 's';
    s.style.animationDelay = (Math.random() * 0.35) + 's';
    s.style.transform = `rotate(${Math.random() * 360}deg)`;
    s.style.borderRadius = Math.random() > 0.5 ? '50%' : '2px';
    els.confetti.appendChild(s);
    setTimeout(() => s.remove(), 3600);
  }
}

/* ================= HUD ================= */
let hudTimer = null;
function showHud(text, pct) {
  els.hudText.textContent = text;
  els.hudBar.innerHTML = `<i style="width:${pct}%"></i>`;
  els.hud.classList.add('show');
  clearTimeout(hudTimer);
  hudTimer = setTimeout(() => els.hud.classList.remove('show'), 900);
}

/* ================= 开关 ================= */
els.tgGlass.addEventListener('change', () => {
  document.body.classList.toggle('no-glass', !els.tgGlass.checked);
});
els.tgDark.addEventListener('change', () => {
  document.body.classList.toggle('light', !els.tgDark.checked);
});
els.tgDock.addEventListener('change', () => {
  if (isDesktop) API.dragEnd(els.tgDock.checked);
  state.docked = els.tgDock.checked;
});
els.btnResetPos.addEventListener('click', () => {
  if (isOverlay) OVL.reset && OVL.reset();
  else if (isDesktop) API.reset && API.reset();
  else showHud('浏览器演示：无窗口可重置', 0);
});
els.btnHide.addEventListener('click', () => {
  if (isDesktop) API.hide();
  else showHud('浏览器演示：无窗口可隐藏', 0);
});
els.btnQuit.addEventListener('click', () => {
  if (isDesktop) API.quit();
  else showHud('浏览器演示：无进程可退出', 0);
});
const activateDsh = () => {
  if (isOverlay) OVL.activate();
  else showHud('桌面版不接入 DSH，此按钮仅插件模式可用', 0);
};
if (els.btnActivate) els.btnActivate.addEventListener('click', activateDsh);
if (els.btnActivate2) els.btnActivate2.addEventListener('click', activateDsh);

/* ================= 状态视图计算 ================= */
function computeBaseView() {
  if (dsi && dsi.top) return 'dsh';
  if (state.pomo.running) return 'timer';
  if (state.media.playing) return 'media';
  return 'idle';
}
function computeRestView() {
  if (state.view === 'banner') return 'banner'; // 横幅期间保持，超时用 computeBaseView 恢复
  return computeBaseView();
}
function refreshStateView() {
  state.view = computeRestView();
  applyView();
  refreshDimTarget();
  syncDshMood();
}

/* ================= 启动 ================= */
function boot() {
  if (!isDesktop && !isOverlay) {
    document.body.classList.add('browser-demo');
  } else if (isDesktop) {
    API.setIgnore(true);
  }

  // 模式差异：浮层模式隐藏桌面专属控件
  if (isOverlay) {
    if (els.btnHide) els.btnHide.style.display = 'none';
    if (els.btnQuit) els.btnQuit.style.display = 'none';
    if (els.tgDock) els.tgDock.closest('.tg-row').style.display = 'none';
  }

  // DSH 状态适配器（overlay 模式由宿主推送真实状态）
  dsi = new Dsi({
    onNotify: (n) => pushNotification(n),
    onCelebrate: () => { confettiBurst(); beep(); },
    onAttention: () => { if (!state.pomo.running) beep(); },
  });

  // 插件面板页签（宿主下发 JSON 规格）
  extTabs = new ExtTabs({ answer: (p) => { if (OVL) OVL.answer(p); } });

  // 视觉条
  els.viz.innerHTML = '';
  for (let i = 0; i < 26; i++) els.viz.appendChild(document.createElement('i'));
  els.miniViz.innerHTML = '';
  for (let i = 0; i < 5; i++) els.miniViz.appendChild(document.createElement('i'));

  applyTrack();
  updateMediaUI();
  updatePomoUI();
  renderNotifications();
  setMood('idle');
  applyView();
  refreshDimTarget();

  if (isOverlay) {
    OVL.onState((payload) => {
      dsi.update(payload);
      if (extTabs) extTabs.render(payload && payload.tabs ? payload.tabs : []);
      const top = dsi.top;
      if (top && top.kind === 'failed') {
        els.pill.classList.remove('shake');
        void els.pill.offsetWidth;
        els.pill.classList.add('shake');
      }
      refreshStateView();
      updatePomoUI();
    });
    if (els.btnTestNotify) els.btnTestNotify.closest('.home-actions') && (els.btnTestNotify.style.display = 'none');
  }

  // URL 参数（截图 / 调试）
  const q = new URLSearchParams(location.search);
  if (q.get('view')) { openPanel(q.get('view')); }
  if (q.get('state') === 'banner') pushNotification(NOTIFY_POOL[0]);
  if (q.get('state') === 'timer') {
    state.pomo.work = 1500; state.pomo.remain = 812; state.pomo.running = true;
    updatePomoUI(); refreshStateView();
  }
  if (q.get('state') === 'media') {
    state.media.playing = true; state.media.pos = 74;
    updateMediaUI(); updateLyric(); refreshStateView();
  }

  // 首次进入的小问候（浮层模式不打扰，真实状态会自己说话）
  if (!isOverlay) {
    setTimeout(() => {
      pushNotification({ emoji: '👋', title: 'MyIsland 灵动岛', body: '点击胶囊展开面板 · 拖动可移动 · 滚动调音量' });
    }, 800);
  }

  requestAnimationFrame(frame);
}

boot();
