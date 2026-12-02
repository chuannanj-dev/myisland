// MyIsland 宿主状态聚合器：会话状态 + 待处理气泡 + 功能模块
// 扩展点：registerModule(name, producer) —— producer(snapshot) 每帧被调用，
// 可向 snapshot.modules[name] 写入任意 JSON 数据，浮层按需消费。
import fs from 'node:fs'
import path from 'node:path'
import { STATE_FILE, DSH_HOME, readConfig, log } from './config.js'

export class IslandState {
  constructor() {
    this.sessions = new Map()      // sid -> { id, title, state, detail, tool, since, stateAt, usage }
    this.timers = new Map()        // sid -> timer（终态 TTL 清除）
    this.pending = new Map()       // id -> view（审批/提问气泡视图）
    this.modules = {}              // 未来功能的数据区
    this.moduleProducers = new Map()
    this.tabsProvider = null       // 插件面板页签 -> [{ id, title, icon, order, blocks }]
    this.lastFlushAt = 0
  }

  registerModule(name, producer) {
    this.moduleProducers.set(name, producer)
    if (!this.modules[name]) this.modules[name] = {}
    return () => this.moduleProducers.delete(name)
  }

  setTabsProvider(fn) {
    this.tabsProvider = typeof fn === 'function' ? fn : null
  }

  _tabs() {
    try {
      if (!this.tabsProvider) return []
      const list = this.tabsProvider()
      if (!Array.isArray(list)) return []
      const json = JSON.stringify(list.slice(0, 12))
      if (json.length > 24000) return [] // 防止插件塞超大规格
      return JSON.parse(json)
    } catch {
      return []
    }
  }

  touch(sid, patch) {
    if (!sid) return
    const cur = this.sessions.get(sid) || {
      id: sid, title: '', state: 'thinking', detail: '', tool: '', since: Date.now(), stateAt: Date.now(), usage: null,
    }
    Object.assign(cur, patch)
    if (patch.state) cur.stateAt = Date.now()
    this.sessions.set(sid, cur)
    if (this.timers.has(sid)) { clearTimeout(this.timers.get(sid)); this.timers.delete(sid) }
    const cfg = readConfig()
    const ttl = patch.state === 'done' ? cfg.holdMs.done : patch.state === 'failed' ? cfg.holdMs.failed : 0
    if (ttl > 0) {
      this.timers.set(sid, setTimeout(() => {
        try { if (this.sessions.delete(sid)) this.flush() } catch {}
      }, ttl))
    }
    this.flush()
  }

  drop(sid) {
    if (!sid) return
    if (this.timers.has(sid)) { clearTimeout(this.timers.get(sid)); this.timers.delete(sid) }
    if (this.sessions.delete(sid)) this.flush()
  }

  addPending(view) {
    this.pending.set(view.id, view)
    this.flush()
  }

  removePending(id) {
    if (this.pending.delete(id)) this.flush()
  }

  // 原子写状态文件：写 tmp → rename 覆盖。浮层 400ms 轮询读取。
  flush() {
    try {
      fs.mkdirSync(DSH_HOME, { recursive: true })
      const now = Date.now()
      this.lastFlushAt = now
      for (const [name, producer] of this.moduleProducers) {
        try {
          const out = producer(this.modules[name] || (this.modules[name] = {}), now)
          if (out !== undefined && out !== this.modules[name]) this.modules[name] = out
        } catch {}
      }
      const items = []
      for (const it of this.sessions.values()) items.push({ ...it })
      const payload = {
        v: 1,
        at: now,
        items,
        pending: Array.from(this.pending.values()).map((p) => ({ ...p, token: undefined })),
        cfg: readConfig(),
        modules: this.modules,
        tabs: this._tabs(),
      }
      const tmp = STATE_FILE + '.tmp'
      fs.writeFileSync(tmp, JSON.stringify(payload), 'utf8')
      fs.renameSync(tmp, STATE_FILE)
    } catch (err) {
      log(`state flush FAIL ${(err && err.code) || ''} ${(err && err.message) || err}`)
    }
  }

  dispose() {
    for (const t of this.timers.values()) clearTimeout(t)
    this.timers.clear()
    this.sessions.clear()
    this.pending.clear()
  }
}
