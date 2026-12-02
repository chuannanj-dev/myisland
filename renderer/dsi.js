// DSH 状态适配器：把宿主推送的会话状态渲染成胶囊视图、气泡与会话列表
// 优先级：审批/提问气泡 > 失败 > 等待授权 > 等待回答 > 完成 > 工具 > 思考
const $ = (id) => document.getElementById(id)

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

export class Dsi {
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
