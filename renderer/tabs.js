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

export class ExtTabs {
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
