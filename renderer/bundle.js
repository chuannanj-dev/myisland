// MyIsland renderer bundle（自动生成，勿手改；重新生成：node tools/build-renderer.cjs）
// 猫耳团子 —— 粉色猫耳团子宠物（SVG 程序化绘制）
// 心情：idle 元气 / happy 开心 / focus 专注 / sweat 冒汗 / question 好奇 / sleep 打盹

let UID = 0;

const MOOD_COPY = {
  idle: '团子今天也很元气哦',
  happy: '团子开心得转圈圈！',
  focus: '团子在陪你专注，加油～',
  sweat: '快结束了，团子替你冒汗！',
  question: '团子好奇：你在看什么？',
  sleep: '团子打了个盹…zzz',
  sad: '团子也有点难过…抱抱它吧',
};

class Mascot {
  constructor(container, { size = 118 } = {}) {
    this.container = container;
    this.uid = ++UID;
    this.mood = 'idle';
    // 瞳孔偏移（弹簧）
    this.px = 0; this.py = 0; this.pvx = 0; this.pvy = 0;
    this.svg = null;
    this._build();
    this._blinkTimer = null;
    this._startBlink();
  }

  _build() {
    const u = this.uid;
    const svg = `
<svg viewBox="0 0 120 120" class="mascot" data-mood="idle" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="mbody${u}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffd9e4"/>
      <stop offset="1" stop-color="#ff9fbb"/>
    </linearGradient>
    <linearGradient id="mear${u}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffc4d5"/>
      <stop offset="1" stop-color="#ff87ab"/>
    </linearGradient>
  </defs>

  <!-- 耳朵 -->
  <path class="m-ear" d="M29 40 L17 6 L49 24 Z" fill="url(#mear${u})" stroke="#e0577f" stroke-width="2" stroke-linejoin="round"/>
  <path class="m-ear" d="M91 40 L103 6 L71 24 Z" fill="url(#mear${u})" stroke="#e0577f" stroke-width="2" stroke-linejoin="round"/>
  <path class="m-ear-in" d="M31.5 35 L24 14 L44 26 Z" fill="#ff7fa6"/>
  <path class="m-ear-in" d="M88.5 35 L96 14 L76 26 Z" fill="#ff7fa6"/>

  <!-- 身体 -->
  <path class="m-body" d="M60 32 C 88 32 97 52 97 71 C 97 90 82 100 60 100 C 38 100 23 90 23 71 C 23 52 32 32 60 32 Z"
        fill="url(#mbody${u})" stroke="#e0577f" stroke-width="2.5"/>

  <!-- 腮红 -->
  <ellipse class="m-blush" cx="35" cy="76" rx="7" ry="4.2" fill="#ff6f9c" opacity=".55"/>
  <ellipse class="m-blush" cx="85" cy="76" rx="7" ry="4.2" fill="#ff6f9c" opacity=".55"/>

  <!-- 正常眼睛 + 瞳孔（可跟随鼠标） -->
  <g class="m-eyes">
    <ellipse class="m-eye" cx="45" cy="64" rx="7.5" ry="9.5" fill="#fff" stroke="#3a2a30" stroke-width="1.6"/>
    <ellipse class="m-eye" cx="75" cy="64" rx="7.5" ry="9.5" fill="#fff" stroke="#3a2a30" stroke-width="1.6"/>
    <g class="m-pupils">
      <circle class="m-pupil" cx="45" cy="66" r="4.4" fill="#3a2a30"/>
      <circle class="m-pupil" cx="75" cy="66" r="4.4" fill="#3a2a30"/>
    </g>
    <circle class="m-glint" cx="47" cy="63" r="1.7" fill="#fff"/>
    <circle class="m-glint" cx="77" cy="63" r="1.7" fill="#fff"/>
  </g>

  <!-- 默认小嘴 -->
  <path class="m-mouth" d="M52 76 Q60 82 68 76" fill="none" stroke="#3a2a30" stroke-width="2.4" stroke-linecap="round"/>

  <!-- 开心：^^ 眼 + 大嘴 -->
  <g class="m-mood m-mood-happy">
    <path d="M37 62 Q45 53 53 62" fill="none" stroke="#3a2a30" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M67 62 Q75 53 83 62" fill="none" stroke="#3a2a30" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M48 74 Q60 90 72 74 Q60 80 48 74 Z" fill="#3a2a30"/>
    <path d="M50 76 Q60 84 70 76" fill="none" stroke="#ff8fae" stroke-width="2"/>
  </g>

  <!-- 专注：皱眉 + 横嘴 -->
  <g class="m-mood m-mood-focus">
    <path d="M38 50 L52 55" stroke="#3a2a30" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M82 50 L68 55" stroke="#3a2a30" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M52 79 L68 79" stroke="#3a2a30" stroke-width="2.4" stroke-linecap="round"/>
  </g>

  <!-- 冒汗：汗滴 + 八字眉 -->
  <g class="m-mood m-mood-sweat">
    <path d="M88 40 q3 7 0 10 q-3 -3 0 -10" fill="#7fd0ff" stroke="#4aa8e8" stroke-width="1"/>
    <path d="M37 52 L52 56" stroke="#3a2a30" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M83 52 L68 56" stroke="#3a2a30" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M55 80 Q60 76 65 80" fill="none" stroke="#3a2a30" stroke-width="2.2" stroke-linecap="round"/>
  </g>

  <!-- 好奇：问号气泡 -->
  <g class="m-mood m-mood-question">
    <circle cx="94" cy="24" r="11" fill="#fff" stroke="#3a2a30" stroke-width="1.6"/>
    <text x="94" y="29.5" text-anchor="middle" font-size="14" font-weight="700" fill="#3a2a30">?</text>
  </g>

  <!-- 打盹：闭眼线 -->
  <g class="m-mood m-mood-sleep">
    <path d="M38 64 Q45 70 52 64" fill="none" stroke="#3a2a30" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M68 64 Q75 70 82 64" fill="none" stroke="#3a2a30" stroke-width="2.4" stroke-linecap="round"/>
  </g>

  <!-- 难过：八字眉下垂 + 撇嘴 + 泪滴 -->
  <g class="m-mood m-mood-sad">
    <path d="M38 56 L52 51" stroke="#3a2a30" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M82 56 L68 51" stroke="#3a2a30" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M52 82 Q60 76 68 82" fill="none" stroke="#3a2a30" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M88 62 q3 7 0 10 q-3 -3 0 -10" fill="#7fd0ff" stroke="#4aa8e8" stroke-width="1"/>
  </g>

  <style>
    .mascot .m-mood { display: none; }
    .mascot[data-mood="happy"] .m-mood-happy { display: block; }
    .mascot[data-mood="focus"] .m-mood-focus { display: block; }
    .mascot[data-mood="sweat"] .m-mood-sweat { display: block; }
    .mascot[data-mood="question"] .m-mood-question { display: block; }
    .mascot[data-mood="sleep"] .m-mood-sleep { display: block; }
    .mascot[data-mood="sad"] .m-mood-sad { display: block; }
    .mascot[data-mood="happy"] .m-eyes, .mascot[data-mood="sleep"] .m-eyes { display: none; }
    .mascot[data-mood="happy"] .m-mouth, .mascot[data-mood="focus"] .m-mouth,
    .mascot[data-mood="sweat"] .m-mouth, .mascot[data-mood="sad"] .m-mouth { display: none; }
    .mascot .m-body, .mascot .m-ear { transition: transform .25s ease; }
    .mascot[data-mood="happy"] .m-body { transform: translateY(-1px); }
    .mascot[data-mood="question"] .m-body { transform: rotate(-6deg) translateY(1px); }
    .mascot.blink .m-eyes { transform: scaleY(0.12); }
    .mascot .m-eyes { transform-origin: 60px 64px; transition: transform .08s; }
    .mascot .m-pupils { transition: transform .12s ease-out; }
  </style>
</svg>`;
    this.container.innerHTML = svg;
    this.svg = this.container.querySelector('svg');
  }

  setMood(mood) {
    if (!MOOD_COPY[mood]) mood = 'idle';
    this.mood = mood;
    if (this.svg) this.svg.dataset.mood = mood;
  }

  get moodCopy() {
    return MOOD_COPY[this.mood] || MOOD_COPY.idle;
  }

  // 瞳孔跟随：传入窗口坐标，内部换算
  lookAt(clientX, clientY) {
    const rect = this.container.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = clientX - cx;
    const dy = clientY - cy;
    const dist = Math.hypot(dx, dy) || 1;
    const maxOff = Math.min(4.5, rect.width / 26);
    const scale = Math.min(1, dist / 180);
    const tx = (dx / dist) * maxOff * scale;
    const ty = (dy / dist) * maxOff * scale;
    // 弹簧逼近
    const k = 18, c = 8;
    this.pvx += (tx - this.px) * k * 0.016 - this.pvx * c * 0.016;
    this.pvy += (ty - this.py) * k * 0.016 - this.pvy * c * 0.016;
    this.px += this.pvx * 0.016;
    this.py += this.pvy * 0.016;
    const pupils = this.svg && this.svg.querySelector('.m-pupils');
    if (pupils) pupils.setAttribute('transform', `translate(${this.px.toFixed(2)} ${this.py.toFixed(2)})`);
  }

  _startBlink() {
    const loop = () => {
      if (!this.svg) return;
      if (this.mood !== 'sleep' && this.mood !== 'happy') {
        this.svg.classList.add('blink');
        setTimeout(() => this.svg && this.svg.classList.remove('blink'), 140);
      }
      this._blinkTimer = setTimeout(loop, 2600 + Math.random() * 3800);
    };
    this._blinkTimer = setTimeout(loop, 2200);
  }

  destroy() {
    clearTimeout(this._blinkTimer);
  }
}

{ MOOD_COPY };

// 插件面板页签渲染器：把宿主下发的 JSON 规格渲染成页签与内容块
// 规格（由宿主插件 registerTab 提供）：
//   { id, title, icon, order, blocks: [
//       { type: 'text', text },
//       { type: 'kv', rows: [{ k, v }] },
//       { type: 'progress', label, value, hint? },
//       { type: 'buttons', items: [{ id, label, style?, value? }] },
//       { type: 'list', items: [{ icon?, title, sub?, action?, value? }] },
//   ] }
// 交互：点击按钮/列表项 → answer({ id: 'tab:<tabId>', action, value })
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
))

class ExtTabs {
  constructor({ answer } = {}) {
    this.answer = typeof answer === 'function' ? answer : () => {}
    this.tabsEl = document.querySelector('.tabs')
    this.sectionsEl = document.getElementById('sections')
    this.tabs = new Map() // id -> { def, el, secEl }
    this.activeExt = null
  }

  render(list) {
    const arr = Array.isArray(list) ? list : []
    const seen = new Set()
    for (const t of arr) {
      if (!t || !t.id) continue
      seen.add(t.id)
      let rec = this.tabs.get(t.id)
      if (!rec) {
        rec = this._create(t.id)
        this.tabs.set(t.id, rec)
      }
      rec.def = t
      rec.el.querySelector('.ext-ico').textContent = String(t.icon || '🧩')
      const label = rec.el.querySelector('.ext-label')
      label.textContent = String(t.title || t.id)
      rec.el.dataset.tab = `ext_${t.id}`
      rec.el.style.order = String(Number(t.order) || 100)
      rec.secEl.id = `sec-ext_${t.id}`
    }
    for (const [id, rec] of Array.from(this.tabs)) {
      if (!seen.has(id)) {
        rec.el.remove()
        rec.secEl.remove()
        this.tabs.delete(id)
        if (this.activeExt === id) this.activeExt = null
      }
    }
    // 按 order 重排（静态页签是 flex 顺序中的固定项，ext 页签按 order 排在其后）
    const sorted = [...this.tabs.values()].sort((a, b) => (Number(a.def.order) || 100) - (Number(b.def.order) || 100))
    for (const rec of sorted) {
      this.tabsEl.appendChild(rec.el)
      this.sectionsEl.appendChild(rec.secEl)
    }
    if (this.activeExt && this.tabs.has(this.activeExt)) this._renderSpec(this.activeExt)
  }

  _create(id) {
    const el = document.createElement('button')
    el.className = 'tab ext'
    el.dataset.tab = `ext_${id}`
    el.innerHTML = '<span class="ext-ico"></span><span class="ext-label"></span>'
    el.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t === el))
      const sec = this.tabs.get(id) && this.tabs.get(id).secEl
      document.querySelectorAll('.sec').forEach((s) => s.classList.toggle('active', s === sec))
      this.onShow(id)
    })
    const secEl = document.createElement('section')
    secEl.className = 'sec ext-sec'
    secEl.id = `sec-ext_${id}`
    this.tabsEl.appendChild(el)
    this.sectionsEl.appendChild(secEl)
    return { def: { id }, el, secEl }
  }

  // 由 island.switchTab 调用（键盘/程序切换时保持激活态同步）
  onShow(id) {
    this.activeExt = id
    this._renderSpec(id)
  }

  _renderSpec(id) {
    const rec = this.tabs.get(id)
    if (!rec) return
    const spec = (rec.def && (rec.def.blocks || rec.def.spec)) || []
    rec.secEl.innerHTML = ''
    if (!spec.length) {
      rec.secEl.innerHTML = '<div class="sess-empty">插件没有提供内容</div>'
      return
    }
    for (const block of spec) rec.secEl.appendChild(this._block(block, id))
  }

  _block(b, tabId) {
    const d = document.createElement('div')
    if (!b || typeof b !== 'object') {
      d.className = 'ext-text'
      d.textContent = String(b || '')
      return d
    }
    switch (b.type) {
      case 'text':
        d.className = 'ext-text'
        d.textContent = String(b.text || '')
        break
      case 'kv': {
        d.className = 'ext-kv'
        for (const row of Array.isArray(b.rows) ? b.rows : []) {
          const r = document.createElement('div')
          r.className = 'ext-kv-row'
          r.innerHTML = `<span class="ext-k">${esc(row && row.k)}</span><span class="ext-v">${esc(row && row.v)}</span>`
          d.appendChild(r)
        }
        break
      }
      case 'progress': {
        const pct = Math.max(0, Math.min(100, Number(b.value) || 0))
        d.className = 'ext-progress'
        d.innerHTML = `<div class="ext-progress-head"><span>${esc(b.label)}</span>
          <span>${esc(b.hint != null ? b.hint : pct.toFixed(0) + '%')}</span></div>
          <div class="ext-bar"><i style="width:${pct}%"></i></div>`
        break
      }
      case 'buttons': {
        d.className = 'ext-buttons'
        for (const it of Array.isArray(b.items) ? b.items : []) {
          const btn = document.createElement('button')
          btn.className = 'btn ' + (it && it.style === 'primary' ? 'primary' : it && it.style === 'danger' ? 'danger' : '')
          btn.textContent = String((it && it.label) || '按钮')
          btn.addEventListener('click', () => this._dispatch(tabId, it && it.id, it && it.value))
          d.appendChild(btn)
        }
        break
      }
      case 'list': {
        d.className = 'ext-list'
        for (const it of Array.isArray(b.items) ? b.items : []) {
          const row = document.createElement('div')
          row.className = 'ext-list-row'
          row.innerHTML = `<span class="ext-list-ico">${esc(it && it.icon)}</span>
            <div class="ext-list-meta">
              <div class="ext-list-title">${esc(it && it.title)}</div>
              <div class="ext-list-sub">${esc(it && it.sub)}</div>
            </div>`
          if (it && it.action) row.addEventListener('click', () => this._dispatch(tabId, it.action, it.value))
          d.appendChild(row)
        }
        break
      }
      default:
        d.className = 'ext-text'
        d.textContent = String(b.text || b.type || '')
    }
    return d
  }

  _dispatch(tabId, action, value) {
    if (!action) return
    this.answer({ id: `tab:${tabId}`, action: String(action), value })
  }
}

// DSH 状态适配器：把宿主推送的会话状态渲染成胶囊视图、气泡与会话列表
// 优先级：审批/提问气泡 > 失败 > 等待授权 > 等待回答 > 完成 > 工具 > 思考

const PRIORITY = {
  'pending-approval': 100,
  'pending-ask': 99,
  failed: 80,
  approval: 70,
  ask: 60,
  done: 50,
  tool: 40,
  thinking: 30,
}

const KIND_META = {
  thinking: { icon: '🤔', label: '思考中', sub: (it) => it.title || '' },
  tool: { icon: '🛠️', label: '执行工具', sub: (it) => it.detail || it.tool || '' },
  approval: { icon: '🛡️', label: '等待授权', sub: (it) => it.detail || '需要授权' },
  ask: { icon: '💬', label: '等待回答', sub: (it) => it.detail || '等待你的回答' },
  done: { icon: '✅', label: '完成', sub: (it) => it.title || '' },
  failed: { icon: '❌', label: '失败', sub: (it) => it.detail || '出错' },
  'pending-approval': { icon: '🛡️', label: '等待授权', sub: (it) => it.toolName || '需要授权' },
  'pending-ask': { icon: '💬', label: '等待回答', sub: (it) => (it.questions && it.questions.length ? `${it.questions.length} 个问题` : '等待你的回答') },
  'pending-custom': { icon: '🔌', label: '插件消息', sub: (it) => it.title || it.body || '来自插件' },
  custom: { icon: '🔌', label: '插件消息', sub: (it) => it.title || it.body || '' },
}

class Dsi {
  constructor({ onNotify, onCelebrate, onAttention } = {}) {
    this.onNotify = onNotify || (() => {})
    this.onCelebrate = onCelebrate || (() => {})
    this.onAttention = onAttention || (() => {})
    this.items = []
    this.pending = []
    this.lastSeen = new Map() // sid -> state，用于终态/审批的边沿触发
    this.notifiedIds = new Set() // 已通知过的 pending id
    this.els = {
      view: $('viewDsh'),
      icon: $('dshIcon'),
      title: $('dshTitle'),
      sub: $('dshSub'),
      dots: $('dshDots'),
      more: $('dshMore'),
      bubble: $('bubble'),
      sessList: $('sessList'),
      sessEmpty: $('sessEmpty'),
      activity: $('sessActivity'),
      homeSys: $('homeSys'),
      sysCpu: $('sysCpu'),
      sysCpuVal: $('sysCpuVal'),
      sysMem: $('sysMem'),
      sysMemVal: $('sysMemVal'),
      sysDisk: $('sysDisk'),
      sysDiskVal: $('sysDiskVal'),
      pill: $('pill'),
    }
  }

  update(payload) {
    if (!payload) return
    this.items = (Array.isArray(payload.items) ? payload.items : []).slice().sort((a, b) => this._rank(b) - this._rank(a))
    this.pending = Array.isArray(payload.pending) ? payload.pending : []
    this.modules = (payload && payload.modules) || {}
    this._edges()
    this._renderPill()
    this._renderBubble()
    this._renderSessions()
    this._renderSystem()
  }

  // 系统监控卡片（首页）：CPU / 内存 / 磁盘
  _renderSystem() {
    const s = this.modules && this.modules.system
    const box = this.els.homeSys
    if (!box) return
    if (!s) { box.classList.remove('show'); return }
    box.classList.add('show')
    const setBar = (bar, val, pct, text) => {
      const p = Math.max(0, Math.min(100, Number(pct) || 0))
      if (bar) bar.style.width = p + '%'
      if (val) val.textContent = text
    }
    setBar(this.els.sysCpu, this.els.sysCpuVal, s.cpu, (s.cpu || 0) + '%')
    setBar(this.els.sysMem, this.els.sysMemVal, s.memPct, `${s.memUsed || 0}M / ${s.memTotal || 0}M`)
    setBar(this.els.sysDisk, this.els.sysDiskVal, s.diskPct, (s.diskPct || 0) + '%')
  }

  _rank(it) {
    if (!it || !it.state) return -1
    return PRIORITY[it.state] ?? -1
  }

  get top() {
    if (this.pending.length) {
      const p = this.pending[0]
      const kind = p.kind === 'approval' ? 'pending-approval'
        : p.kind === 'ask' ? 'pending-ask'
          : 'pending-custom'
      return { kind, item: p, view: p }
    }
    if (this.items.length) {
      const it = this.items[0]
      return { kind: it.state, item: it, view: it }
    }
    return null
  }

  get hasBubble() { return this.pending.length > 0 }

  get bubblePx() {
    const b = this.els.bubble
    return b && b.style.display !== 'none' ? Math.ceil(b.getBoundingClientRect().height) + 12 : 0
  }

  // 状态边沿：进入审批/提问 → 提示音；完成 → 撒花 + 通知；失败 → 通知
  _edges() {
    for (const it of this.items) {
      const prev = this.lastSeen.get(it.id)
      if (prev === it.state) continue
      this.lastSeen.set(it.id, it.state)
      if (it.state === 'done') { this.onCelebrate(); this.onNotify({ emoji: '✅', title: '任务完成', body: it.title || '会话完成' }) }
      else if (it.state === 'failed') { this.onNotify({ emoji: '❌', title: '任务失败', body: it.detail || '出错' }) }
      else if (it.state === 'approval' || it.state === 'ask') { this.onAttention(); this.onNotify({ emoji: '🛡️', title: '需要你的操作', body: it.detail || it.state }) }
    }
    for (const id of Array.from(this.lastSeen.keys())) {
      if (!this.items.some((it) => it.id === id)) this.lastSeen.delete(id)
    }
    for (const p of this.pending) {
      if (!this.notifiedIds.has(p.id)) {
        this.notifiedIds.add(p.id)
        this.onAttention()
      }
    }
  }

  _renderPill() {
    const top = this.top
    const v = this.els.view
    if (!top) { v.classList.remove('active'); v.className = 'view view-dsh'; return }
    const meta = KIND_META[top.kind] || KIND_META.thinking
    v.className = `view view-dsh dsh-${top.kind} active`
    this.els.icon.textContent = meta.icon
    this.els.title.textContent = meta.label
    this.els.sub.textContent = meta.sub(top.view)
    this.els.dots.style.display = (top.kind === 'thinking' || top.kind === 'tool') ? 'flex' : 'none'
    // 多会话折叠计数
    const n = this.items.length + this.pending.length
    this.els.more.style.display = n > 1 ? 'flex' : 'none'
    this.els.more.textContent = '+' + (n - 1)
  }

  _renderBubble() {
    const b = this.els.bubble
    if (!this.pending.length) { b.innerHTML = ''; b.style.display = 'none'; return }
    const p = this.pending[0]
    b.style.display = 'block'
    if (p.kind === 'approval') this._renderApprovalBubble(b, p)
    else if (p.kind === 'ask') this._renderAskBubble(b, p)
    else this._renderCustomBubble(b, p)
  }

  // 第三方插件气泡：标题 + 正文 + 自定义按钮，点击回传 { id, action }
  _renderCustomBubble(b, p) {
    b.innerHTML = ''
    const card = document.createElement('div')
    card.className = 'bubble-card b-custom'
    const buttons = Array.isArray(p.buttons) ? p.buttons : []
    const btns = buttons.map((x) => {
      const cls = x.style === 'primary' ? 'primary' : x.style === 'danger' ? 'danger' : ''
      return `<button class="btn ${cls}" data-act="${this._esc(x.id)}">${this._esc(x.label)}</button>`
    }).join('')
    card.innerHTML = `
      <div class="b-head"><span class="b-ico">🔌</span><div class="b-titles">
        <div class="b-title">${this._esc(p.title || '插件消息')}</div>
        <div class="b-tool">${this._esc(p.source || 'plugin')}</div>
      </div></div>
      ${p.body ? `<div class="b-reason">${this._esc(p.body)}</div>` : ''}
      <div class="b-actions">${btns || '<button class="btn subtle" data-act="__dismiss">关闭</button>'}</div>`
    card.querySelectorAll('button').forEach((btn) => {
      btn.addEventListener('click', () => {
        const api = window.islandOverlay
        if (!api) return
        const act = btn.dataset.act
        api.answer({ id: p.id, action: act === '__dismiss' ? 'closed' : act })
      })
    })
    b.appendChild(card)
  }

  _renderApprovalBubble(b, p) {
    b.innerHTML = ''
    const card = document.createElement('div')
    card.className = 'bubble-card b-approval'
    card.innerHTML = `
      <div class="b-head"><span class="b-ico">🛡️</span><div class="b-titles">
        <div class="b-title">需要授权</div>
        <div class="b-tool">${this._esc(p.toolName || '')}</div>
      </div></div>
      ${p.reason ? `<div class="b-reason">${this._esc(p.reason)}</div>` : ''}
      <div class="b-actions">
        <button class="btn primary" data-act="allowed-once">允许一次</button>
        <button class="btn danger" data-act="rejected">拒绝</button>
        <button class="btn subtle" data-act="delegate">改用官方卡片</button>
      </div>`
    card.querySelectorAll('button').forEach((btn) => {
      btn.addEventListener('click', () => {
        const act = btn.dataset.act
        const api = window.islandOverlay
        if (api) api.answer(act === 'delegate'
          ? { id: p.id, action: 'delegate' }
          : { id: p.id, outcome: act })
      })
    })
    b.appendChild(card)
  }

  _renderAskBubble(b, p) {
    b.innerHTML = ''
    const card = document.createElement('div')
    card.className = 'bubble-card b-ask'
    const qs = Array.isArray(p.questions) ? p.questions : []
    card.innerHTML = `
      <div class="b-head"><span class="b-ico">💬</span><div class="b-titles">
        <div class="b-title">需要你的回答</div>
        <div class="b-tool">${qs.length} 个问题</div>
      </div></div>
      <div class="b-questions"></div>
      <div class="b-actions">
        <button class="btn primary" id="bSubmit">提交</button>
        <button class="btn subtle" id="bSkip">跳过（转官方）</button>
      </div>`
    const box = card.querySelector('.b-questions')
    qs.forEach((q) => {
      const item = document.createElement('div')
      item.className = 'b-q'
      item.innerHTML = `<div class="b-q-title">${this._esc(q.question || '')}</div>`
      const opts = Array.isArray(q.options) ? q.options : []
      if (opts.length) {
        const list = document.createElement('div')
        list.className = 'b-q-opts'
        opts.forEach((o) => {
          const chip = document.createElement('button')
          chip.className = 'chip b-opt'
          chip.textContent = o.label
          if (o.description) chip.title = o.description
          chip.dataset.selected = '0'
          chip.addEventListener('click', () => {
            if (q.multiSelect) {
              chip.dataset.selected = chip.dataset.selected === '1' ? '0' : '1'
            } else {
              list.querySelectorAll('.b-opt').forEach((x) => { x.dataset.selected = '0' })
              chip.dataset.selected = '1'
            }
          })
          list.appendChild(chip)
        })
        item.appendChild(list)
      }
      const input = document.createElement('input')
      input.className = 'b-q-input'
      input.type = 'text'
      input.placeholder = '也可以直接输入…'
      input.addEventListener('focus', () => window.islandOverlay && window.islandOverlay.keyboard(true))
      input.addEventListener('blur', () => window.islandOverlay && window.islandOverlay.keyboard(false))
      item.appendChild(input)
      item.dataset.qid = q.id
      item.dataset.multi = q.multiSelect ? '1' : '0'
      box.appendChild(item)
    })

    card.querySelector('#bSkip').addEventListener('click', () => {
      window.islandOverlay && window.islandOverlay.answer({ id: p.id, action: 'delegate' })
    })
    card.querySelector('#bSubmit').addEventListener('click', () => {
      const answers = []
      box.querySelectorAll('.b-q').forEach((item) => {
        const selected = []
        item.querySelectorAll('.b-opt').forEach((c) => {
          if (c.dataset.selected === '1') selected.push(c.textContent)
        })
        const custom = item.querySelector('.b-q-input').value.trim()
        if (selected.length || custom) answers.push({ id: item.dataset.qid, selected, custom: custom || undefined })
      })
      if (answers.length) window.islandOverlay && window.islandOverlay.answer({ id: p.id, answers })
    })
    b.appendChild(card)
  }

  _renderSessions() {
    const list = this.els.sessList
    list.innerHTML = ''
    const has = this.items.length > 0 || this.pending.length > 0
    this.els.sessEmpty.style.display = has ? 'none' : 'block'
    if (has) {
      // 气泡项置顶显示
      for (const p of this.pending) {
        const row = this._sessRow({
          state: p.kind === 'approval' ? 'approval' : p.kind === 'ask' ? 'ask' : 'pending-custom',
          title: p.kind === 'approval' ? (p.toolName || '审批') : p.kind === 'ask' ? '提问' : (p.title || '插件消息'),
          detail: p.kind === 'approval' ? '待你在胶囊上决定' : p.kind === 'ask' ? '待你在胶囊上作答' : '插件消息',
          since: Date.now(),
        })
        row.classList.add('is-pending')
        list.appendChild(row)
      }
      for (const it of this.items) {
        list.appendChild(this._sessRow({
          state: it.state,
          title: it.title || '(未命名会话)',
          detail: it.detail || '',
          since: it.since,
        }))
      }
    }
    this._renderActivity()
  }

  // 活动：子代理 / 工作流 / 目标（来自宿主 modules）
  _renderActivity() {
    const box = this.els.activity
    if (!box) return
    const mods = this.modules || {}
    const subs = (mods.subagents && Array.isArray(mods.subagents.running)) ? mods.subagents.running : []
    const wfs = (mods.workflows && Array.isArray(mods.workflows.running)) ? mods.workflows.running : []
    const goals = (mods.goals && Array.isArray(mods.goals.list)) ? mods.goals.list : []
    box.innerHTML = ''
    if (!subs.length && !wfs.length && !goals.length) return
    const head = document.createElement('div')
    head.className = 'act-head'
    head.textContent = '动态'
    box.appendChild(head)
    const addRow = (icon, title, sub) => {
      const row = document.createElement('div')
      row.className = 'act-row'
      row.innerHTML = `<span class="act-ico">${icon}</span><div class="act-meta">
        <div class="act-title">${this._esc(title)}</div>
        <div class="act-sub">${this._esc(sub)}</div></div>`
      row.addEventListener('click', () => { window.islandOverlay && window.islandOverlay.activate() })
      box.appendChild(row)
    }
    for (const s of subs) addRow('🤖', '子代理运行中', `${s.provider || 'agent'} · ${this._elapsed(s.startedAt)}`)
    for (const w of wfs) addRow('🔁', w.name || 'workflow', `${w.phase || w.log || '运行中'} · ${this._elapsed(w.startedAt)}`)
    for (const g of goals) addRow('🎯', `目标 · ${g.phase || ''}`, `${g.objective || ''}（${g.rounds || 0} 轮）`)
  }

  _sessRow({ state, title, detail, since }) {
    const meta = KIND_META[state] || KIND_META.thinking
    const row = document.createElement('div')
    row.className = `sess-row sess-${state}`
    row.innerHTML = `
      <span class="s-ico">${meta.icon}</span>
      <div class="s-meta">
        <div class="s-title">${this._esc(title)}</div>
        <div class="s-sub">${this._esc(detail || meta.label)}</div>
      </div>
      <div class="s-right">
        <span class="s-elapsed">${this._elapsed(since)}</span>
        <button class="s-open" title="打开 DSH">↗</button>
      </div>`
    row.querySelector('.s-open').addEventListener('click', () => {
      window.islandOverlay && window.islandOverlay.activate()
    })
    row.addEventListener('click', () => {
      window.islandOverlay && window.islandOverlay.activate()
    })
    return row
  }

  _elapsed(since) {
    if (!since) return ''
    const s = Math.max(0, Math.floor((Date.now() - since) / 1000))
    if (s < 60) return `${s}秒`
    const m = Math.floor(s / 60)
    if (m < 60) return `${m}分`
    return `${Math.floor(m / 60)}时${m % 60}分`
  }

  _esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    ))
  }
}

// MyIsland 灵动岛 — 渲染层核心
// 胶囊状态机 + 弹簧动画 + 媒体/番茄钟/通知 + DSH 状态适配（三种模式：
// overlay = DSH 插件浮层 / desktop = 独立 Electron 桌面版 / demo = 浏览器演示）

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
