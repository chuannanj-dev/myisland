// MyIsland 宿主插件：监听 DSH 真实事件 → 状态文件；审批/提问气泡应答者；
// 复用 DSH 自带 Electron 拉起置顶浮层。
// 架构与 dsh-island-overlay 同源（事件 → 状态文件 → 浮层轮询），
// 但状态机、UI 与扩展点均为本项目的独立实现。
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import crypto from 'node:crypto'
import { spawn, execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import {
  DSH_HOME, CONFIG_FILE, STATE_FILE, ANSWERS_FILE, FOREGROUND_FILE, POS_FILE,
  OVERLAY_LOCK, RUNTIME_DIR, readConfig, writeConfig, log,
} from './config.js'
import { IslandState } from './state.js'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const PKG = path.join(HERE, '..')
const PKG_VERSION = (() => {
  try { return JSON.parse(fs.readFileSync(path.join(PKG, 'package.json'), 'utf8')).version || '0.0.0' } catch { return '0.0.0' }
})()
const OVERLAY_DIR = path.join(PKG, 'overlay')

// 宿主进程本身是 DeepSeek Harness.exe（以 ELECTRON_RUN_AS_NODE 模式跑）。
// 安装目录带 resources/app.asar，Electron 会优先加载它而忽略命令行 app 目录，
// 所以把运行时镜像一份到别处（不带 app.asar），浮层才能跑起来。
const ELECTRON_EXE = process.execPath
const IS_ELECTRON = /deepseek harness|electron/i.test(path.basename(ELECTRON_EXE))

const HEARTBEAT_MS = 3000
function bubbleMs() { return Number(process.env.MYISLAND_BUBBLE_MS) || 30 * 60 * 1000 } // 气泡作答窗口
const VISIBLE_TTL = 20000 // 浮层可见性心跳：超过即视为不可见

const FAIL_KINDS = new Set(['error', 'blocked', 'max-tokens'])
const QUIET_KINDS = new Set(['aborted', 'interrupted', 'forked'])

export default {
  name: 'myisland',
  apply(root) {
    const state = new IslandState()
    const disposers = []

    // ── 扩展点：其他插件 inject: ['myisland'] 可注册功能模块、面板页签与气泡 ──
    try {
      ctxProvide(root, 'myisland', {
        state,
        registerModule: (name, producer) => state.registerModule(name, producer),
        // 面板页签：registerTab({ id, title, icon, order, blocks }, { refresh, onAction }) → { id, refresh, remove }
        registerTab: (def, handlers) => registerTab(def, handlers),
        // 第三方气泡：pushBubble(spec, { onAnswer }) 返回 { id, close }
        // onAnswer 收到 { action } | { outcome } | { answers } | { action: 'timeout' | 'closed' }
        pushBubble: (spec, handlers) => pushBubble(spec, handlers),
      })
    } catch (err) { log('provide failed: ' + ((err && err.message) || err)) }

    // ── 内置功能模块：统计 ──
    const stats = { sessions: 0, turns: 0, tools: 0, approvals: 0, failed: 0 }
    state.registerModule('stats', (out) => {
      out.sessions = stats.sessions
      out.turns = stats.turns
      out.tools = stats.tools
      out.approvals = stats.approvals
      out.failed = stats.failed
      return out
    })

    // ── 内置功能模块：系统监控（CPU / 内存 / 磁盘）──
    const sys = { lastCpu: os.cpus(), cpu: 0, memUsed: 0, memTotal: os.totalmem(), diskPct: 0, updatedAt: 0 }

    function sampleCpu() {
      const cur = os.cpus()
      let idle = 0
      let total = 0
      for (let i = 0; i < cur.length && i < sys.lastCpu.length; i++) {
        const a = sys.lastCpu[i].times
        const b = cur[i].times
        idle += b.idle - a.idle
        total += (b.user - a.user) + (b.nice - a.nice) + (b.sys - a.sys) + (b.idle - a.idle) + (b.irq - a.irq)
      }
      sys.lastCpu = cur
      if (!total) return sys.cpu
      return Math.max(0, Math.min(100, 100 - (idle / total) * 100))
    }

    state.registerModule('system', (out) => {
      try {
        const now = Date.now()
        if (now - sys.updatedAt > 1900) { // 2 秒采样一次，避免每次 flush 都算
          sys.updatedAt = now
          sys.cpu = sampleCpu()
          const total = os.totalmem()
          sys.memTotal = total
          sys.memUsed = total - os.freemem()
          try {
            const st = fs.statfsSync(os.homedir())
            const used = (st.blocks - st.bavail) * st.bsize
            const totalB = st.blocks * st.bsize
            sys.diskPct = totalB ? Math.round((used / totalB) * 100) : 0
          } catch { sys.diskPct = 0 }
        }
        out.cpu = Math.round(sys.cpu)
        out.memUsed = Math.round(sys.memUsed / 1048576)
        out.memTotal = Math.round(sys.memTotal / 1048576)
        out.memPct = sys.memTotal ? Math.round((sys.memUsed / sys.memTotal) * 100) : 0
        out.diskPct = sys.diskPct
        out.uptimeMin = Math.round(os.uptime() / 60)
      } catch {}
      return out
    })

    // ── 活动数据：子代理 / 工作流 / 目标 ──
    const subagents = new Map() // childId -> { id, parent, provider, local, startedAt, status }
    const workflows = new Map() // runId -> { id, name, desc, phase, log, startedAt, status }
    const goals = new Map()     // sessionId -> { objective, phase, rounds, updatedAt }
    const ACTIVITY_KEEP_MS = 15000

    state.registerModule('subagents', (out) => {
      const running = [...subagents.values()].filter((s) => s.status === 'running')
      out.running = running.slice(0, 10)
      out.count = running.length
      return out
    })
    state.registerModule('workflows', (out) => {
      const running = [...workflows.values()].filter((w) => w.status === 'running')
      out.running = running.slice(0, 10)
      out.count = running.length
      return out
    })
    state.registerModule('goals', (out) => {
      out.list = [...goals.entries()].slice(0, 10).map(([sid, g]) => ({ sessionId: sid, ...g }))
      return out
    })

    function onSubagentStart(info) {
      try {
        if (!info || !info.id) return
        const id = String(info.id)
        subagents.set(id, {
          id,
          parent: String(info.parentSessionId || ''),
          provider: String(info.provider || ''),
          local: !!info.local,
          startedAt: Date.now(),
          status: 'running',
        })
        state.flush()
      } catch {}
    }

    function onSubagentEnd(info) {
      try {
        const id = info && (info.id || info.runId || (info.child && info.child.id))
        if (!id) return
        const rec = subagents.get(String(id))
        if (!rec) return
        const raw = (info && info.result && (info.result.stopReason || info.result)) || 'completed'
        const stop = String(raw && raw.kind ? raw.kind : raw)
        rec.status = stop === 'completed' ? 'done' : 'failed'
        rec.stopReason = stop
        rec.endedAt = Date.now()
        state.flush()
        setTimeout(() => { try { if (subagents.delete(String(id))) state.flush() } catch {} }, ACTIVITY_KEEP_MS)
      } catch {}
    }

    function onWorkflowStart(info) {
      try {
        if (!info || !info.id) return
        const id = String(info.id)
        workflows.set(id, {
          id,
          name: String((info.meta && info.meta.name) || 'workflow'),
          desc: String((info.meta && info.meta.description) || '').slice(0, 120),
          phase: '',
          log: '',
          startedAt: Date.now(),
          status: 'running',
        })
        state.flush()
      } catch {}
    }

    function onWorkflowPhase(info, title) {
      try {
        const rec = info && workflows.get(String(info.id))
        if (rec) { rec.phase = String(title || '').slice(0, 60); state.flush() }
      } catch {}
    }

    function onWorkflowLog(info, message) {
      try {
        const rec = info && workflows.get(String(info.id))
        if (rec) { rec.log = String(message || '').split('\n')[0].slice(0, 80); state.flush() }
      } catch {}
    }

    function onWorkflowEnd(info, result) {
      try {
        const id = info && String(info.id)
        const rec = id && workflows.get(id)
        if (!rec) return
        const raw = (result && (result.stopReason || result.status || result.result)) || 'completed'
        const stop = String(raw && raw.kind ? raw.kind : raw)
        rec.status = /fail|error|abort/i.test(stop) ? 'failed' : 'done'
        rec.endedAt = Date.now()
        state.flush()
        setTimeout(() => { try { if (workflows.delete(id)) state.flush() } catch {} }, ACTIVITY_KEEP_MS)
      } catch {}
    }

    function onGoalChanged(payload) {
      try {
        const sid = payload && payload.agent && String(payload.agent.id)
        if (!sid) return
        const change = payload && payload.change
        const goal = change && change.goal
        if (!goal || (change && change.operation === 'clear')) goals.delete(sid)
        else {
          goals.set(sid, {
            objective: String(goal.objective || '').slice(0, 120),
            phase: String(goal.phase || ''),
            rounds: Number(goal.roundsStarted) || 0,
            updatedAt: Date.now(),
          })
        }
        state.flush()
      } catch {}
    }

    // ── 标题 ──
    function titleOf(session) {
      try {
        const svc = typeof root.get === 'function' ? root.get('sessionTitle') : null
        if (svc && typeof svc.get === 'function' && session) {
          const snap = svc.get(session)
          const t = typeof snap === 'string' ? snap : (snap && (snap.title || snap.text))
          if (t) return String(t).trim().slice(0, 80)
        }
      } catch {}
      try {
        for (const v of [session && session.name, session && session.title, session && session.label]) {
          const s = String(v == null ? '' : v).trim()
          if (s) return s.slice(0, 80)
        }
      } catch {}
      return ''
    }

    // ── 会话事件 → 状态 ──
    function onEvent(session, event) {
      try {
        const sid = session && session.id ? String(session.id) : ''
        if (!sid) return
        const type = String((event && event.type) || '')
        const data = (event && event.data) || {}
        const name = titleOf(session)

        switch (type) {
          case 'turn/start':
            stats.turns += 1
            touchState(sid, { state: 'thinking', detail: '', tool: '', since: Date.now(), title: name })
            break
          case 'assistant/message': {
            // 流式回复：带 reasoning 说明还在思考；usage 顺手存下
            const usage = data.usage
            const cur = state.sessions.get(sid)
            if (cur && cur.state === 'thinking' && usage) touchState(sid, { usage, title: name })
            else if (!cur) touchState(sid, { state: 'thinking', detail: '', since: Date.now(), title: name, usage: usage || null })
            break
          }
          case 'tool/call':
            stats.tools += 1
            touchState(sid, { state: 'tool', detail: String(data.name || '工具'), tool: String(data.name || ''), title: name })
            break
          case 'tool/result': {
            const cur = state.sessions.get(sid)
            if (cur) {
              const err = data.error
              touchState(sid, { state: 'thinking', detail: err ? String(err.name || '工具出错') : '', title: name })
            }
            break
          }
          case 'approval/asked':
            touchState(sid, { state: 'approval', detail: String(data.toolName || data.name || '需要授权'), title: name })
            break
          case 'approval/decided':
            if (state.sessions.has(sid)) touchState(sid, { state: 'thinking', detail: '', title: name })
            break
          case 'session/title': {
            const t = String(data.title == null ? '' : data.title).trim()
            const cur = state.sessions.get(sid)
            if (cur && t) touchState(sid, { title: t.slice(0, 80) })
            break
          }
          case 'turn/end': {
            const reason = data.reason || {}
            const kind = String(reason.kind || '')
            if (QUIET_KINDS.has(kind)) { state.drop(sid); break }
            if (FAIL_KINDS.has(kind)) {
              stats.failed += 1
              const msg = (reason.error && (reason.error.message || reason.error.code)) || kind
              touchState(sid, { state: 'failed', detail: String(msg).split('\n')[0].slice(0, 60), since: Date.now(), title: name })
            } else {
              touchState(sid, { state: 'done', detail: '', since: Date.now(), title: name })
            }
            break
          }
        }
      } catch (err) { log('onEvent FAIL ' + ((err && err.message) || err)) }
    }

    function touchState(sid, patch) {
      state.touch(sid, patch)
      if (patch.state === 'approval' || patch.state === 'ask') {
        if (patch.state === 'approval') stats.approvals += 1
      }
    }

    // ── 审批 / 提问气泡应答者 ──
    let foreground = false    // DSH 主窗口是否在前台
    let overlayVisible = false
    let visibleAt = 0
    let overlayToken = ''

    const pendings = new Map()
    let pendingSeq = 0

    function ensureToken() {
      if (!overlayToken) overlayToken = crypto.randomBytes(16).toString('hex')
      return overlayToken
    }

    function answer(id, value, opts) {
      try {
        const rec = pendings.get(id)
        if (!rec || rec.settled) return false
        rec.settled = true
        clearTimeout(rec.timer)
        pendings.delete(id)
        state.removePending(id)
        if (rec.sid && !(opts && opts.keepState)) touchState(rec.sid, { state: 'thinking', detail: '' })
        Promise.resolve()
          .then(() => (typeof value === 'function' ? value() : value))
          .then((finalValue) => rec.resolve(finalValue))
          .catch((err) => {
            log('answer FAIL ' + id + ' ' + ((err && err.message) || err))
            if (typeof rec.reject === 'function') rec.reject(err)
            else rec.resolve('cancelled')
          })
        return true
      } catch (err) { log('answer THREW ' + id + ' ' + ((err && err.message) || err)); return false }
    }

    function delegateAll(reason) {
      for (const [id, rec] of Array.from(pendings)) {
        if (!rec || rec.settled) continue
        log('delegate ' + id + ' (' + reason + ') -> official card')
        answer(id, rec.next ? () => rec.next() : 'cancelled', { keepState: true })
      }
    }

    function overlayAlive() {
      return overlayVisible && (Date.now() - visibleAt) < VISIBLE_TTL
    }

    function makeAnswerer(kind, makeView, enabled) {
      return (req, next) => {
        if (foreground) { log('answerer skip: foreground'); return next() }
        if (!overlayAlive()) { log('answerer skip: overlay not visible'); return next() }
        if (enabled && !enabled()) { log('answerer skip: disabled'); return next() }
        let view
        try { view = makeView(req) } catch { return next() }
        const id = view.id
        view.token = ensureToken()
        log('answerer create ' + id + ' kind=' + kind)
        let settleResolve, settleReject
        const p = new Promise((res, rej) => { settleResolve = res; settleReject = rej })
        const sid = view.sessionId || ''
        const rec = { view, kind, sid, resolve: settleResolve, reject: settleReject, timer: null, settled: false, next }
        pendings.set(id, rec)
        state.addPending({ ...view, token: undefined })
        if (sid) touchState(sid, { state: kind === 'approval' ? 'approval' : 'ask', detail: kind === 'approval' ? (view.toolName || '需要授权') : '等待你的回答' })
        rec.timer = setTimeout(() => { log('answerer TIMEOUT ' + id); answer(id, () => next(), { keepState: true }) }, bubbleMs())
        if (req && req.signal && typeof req.signal.addEventListener === 'function') {
          req.signal.addEventListener('abort', () => { log('answerer ABORT ' + id); answer(id, 'cancelled') }, { once: true })
        }
        return p
      }
    }

    function pickReason(req) {
      const r = req && req.reason
      if (typeof r === 'string' && r) return r
      const d = req && req.displayReason
      if (d && typeof d === 'object') return String(d['zh-CN'] || d.zh || d.en || '').slice(0, 300)
      return ''
    }

    const approvalAnswerer = makeAnswerer('approval', (req) => ({
      id: 'ap' + (++pendingSeq) + '-' + Date.now().toString(36),
      kind: 'approval',
      sessionId: req && req.agent ? String(req.agent.id) : '',
      toolName: String((req && req.toolName) || ''),
      callId: req && req.callId,
      reason: pickReason(req),
    }), () => readConfig().bubble.approval)

    const questionAnswerer = makeAnswerer('ask', (req) => ({
      id: 'q' + (++pendingSeq) + '-' + Date.now().toString(36),
      kind: 'ask',
      sessionId: req && req.agent ? String(req.agent.id) : '',
      callId: req && req.wait && req.wait.callId,
      questions: Array.isArray(req && req.questions) ? req.questions : [],
    }), () => readConfig().bubble.ask)

    // ── 第三方插件气泡（pushBubble 回传闭环）──
    // 与内置审批/提问共用 answers 文件与 token 校验；回复通过 onAnswer 回调交给插件。
    const external = new Map() // id -> { view, onAnswer, timer, settled }
    let extSeq = 0

    function settleExternal(id, payload) {
      const rec = external.get(id)
      if (!rec || rec.settled) return false
      rec.settled = true
      clearTimeout(rec.timer)
      external.delete(id)
      state.removePending(id)
      try { rec.onAnswer && rec.onAnswer(payload) } catch (err) { log('pushBubble onAnswer FAIL ' + ((err && err.message) || err)) }
      return true
    }

    function pushBubble(spec, handlers) {
      try {
        const view = {
          id: String((spec && spec.id) || ('x' + (++extSeq) + '-' + Date.now().toString(36))),
          kind: 'custom',
          title: String((spec && spec.title) || '插件消息').slice(0, 60),
          body: String((spec && spec.body) || '').slice(0, 500),
          source: String((spec && spec.source) || 'plugin').slice(0, 30),
          buttons: Array.isArray(spec && spec.buttons)
            ? spec.buttons.slice(0, 4).map((b) => ({
              id: String((b && b.id) || 'ok').slice(0, 20),
              label: String((b && b.label) || '好的').slice(0, 20),
              style: b && b.style === 'primary' ? 'primary' : (b && b.style === 'danger' ? 'danger' : 'default'),
            }))
            : [],
        }
        view.token = ensureToken()
        const rec = {
          view,
          onAnswer: handlers && typeof handlers.onAnswer === 'function' ? handlers.onAnswer : null,
          timer: null,
          settled: false,
        }
        external.set(view.id, rec)
        state.addPending(view)
        const ttl = Math.max(1000, Math.min(10 * 60 * 1000, Number((spec && spec.ttl) || 60000)))
        rec.timer = setTimeout(() => { settleExternal(view.id, { action: 'timeout' }) }, ttl)
        return {
          id: view.id,
          close: (reason) => settleExternal(view.id, { action: String(reason || 'closed') }),
        }
      } catch (err) {
        log('pushBubble FAIL ' + ((err && err.message) || err))
        return { id: '', close: () => {} }
      }
    }

    // ── 插件面板页签注册表 ──
    const tabs = new Map() // id -> { id, title, icon, order, spec, refresh, onAction }
    let tabSeq = 0

    function registerTab(def, handlers) {
      try {
        const id = String((def && def.id) || ('t' + (++tabSeq)))
        const tab = {
          id,
          title: String((def && def.title) || id).slice(0, 20),
          icon: String((def && def.icon) || '🧩').slice(0, 4),
          order: Number((def && def.order) || 100),
          spec: (def && (def.blocks || def.spec)) || [],
          refresh: handlers && typeof handlers.refresh === 'function' ? handlers.refresh : null,
          onAction: handlers && typeof handlers.onAction === 'function' ? handlers.onAction : null,
        }
        tabs.set(id, tab)
        state.flush()
        return {
          id,
          refresh: () => { try { state.flush() } catch {} },
          remove: () => { tabs.delete(id); try { state.flush() } catch {} },
        }
      } catch (err) {
        log('registerTab FAIL ' + ((err && err.message) || err))
        return { id: '', refresh: () => {}, remove: () => {} }
      }
    }

    state.setTabsProvider(() => Array.from(tabs.values()).map((t) => ({
      id: t.id,
      title: t.title,
      icon: t.icon,
      order: t.order,
      blocks: (() => {
        try {
          const s = t.refresh ? t.refresh() : t.spec
          return Array.isArray(s) ? s.slice(0, 24) : []
        } catch { return [] }
      })(),
    })))

    // ── 浮层回写文件的读取 ──
    let answerSeq = 0
    function ingestAnswers() {
      try {
        const raw = fs.readFileSync(ANSWERS_FILE, 'utf8').replace(/^\uFEFF/, '')
        const arr = JSON.parse(raw)
        if (!Array.isArray(arr)) return
        const handled = new Set()
        for (const entry of arr) {
          const seq = Number(entry && entry.seq)
          if (!Number.isFinite(seq)) { handled.add(seq); continue }
          if (seq <= answerSeq) { handled.add(seq); continue }
          const id = entry && entry.id
          // 插件页签动作：id = "tab:<tabId>"
          if (id && String(id).startsWith('tab:')) {
            const tabId = String(id).slice(4)
            const tab = tabs.get(tabId)
            if (tab && overlayToken && entry.token !== overlayToken) {
              log('ingestAnswers REJECT bad token (tab) id=' + id)
              handled.add(seq)
              continue
            }
            if (tab && tab.onAction) {
              try { tab.onAction(String(entry.action || ''), entry) } catch (err) { log('tab onAction FAIL ' + ((err && err.message) || err)) }
            }
            handled.add(seq)
            continue
          }
          const rec = id && pendings.get(id)
          const ext = id && external.get(id)
          log('ingestAnswers seq=' + seq + ' id=' + id + ' rec=' + (rec ? 'yes(' + rec.kind + ')' : 'null') + ' ext=' + (ext ? 'yes' : 'null'))
          if (rec && rec.view.token && entry.token !== rec.view.token) {
            log('ingestAnswers REJECT bad token id=' + id)
            handled.add(seq)
            continue
          }
          if (ext) {
            if (ext.view.token && entry.token !== ext.view.token) {
              log('ingestAnswers REJECT bad token (custom) id=' + id)
              handled.add(seq)
              continue
            }
            settleExternal(id, {
              action: entry && entry.action,
              outcome: entry && entry.outcome,
              answers: entry && entry.answers,
            })
            handled.add(seq)
            continue
          }
          let consumed = false
          if (rec) {
            if (entry && entry.action === 'delegate') {
              answer(id, rec.next ? () => rec.next() : 'cancelled', { keepState: true })
              consumed = true
            } else if (rec.kind === 'approval') {
              if (entry.outcome === 'allowed-once' || entry.outcome === 'rejected') { answer(id, entry.outcome); consumed = true }
            } else if (rec.kind === 'ask') {
              if (Array.isArray(entry.answers) && entry.answers.length) { answer(id, { answers: entry.answers }); consumed = true }
            }
            if (!consumed) continue
          }
          handled.add(seq)
        }
        if (handled.size) {
          let cur = []
          try { cur = JSON.parse(fs.readFileSync(ANSWERS_FILE, 'utf8').replace(/^\uFEFF/, '')) } catch {}
          if (!Array.isArray(cur)) cur = []
          const nextArr = cur.filter((e) => !handled.has(Number(e && e.seq)))
          const tmp = ANSWERS_FILE + '.host.tmp'
          fs.writeFileSync(tmp, JSON.stringify(nextArr), 'utf8')
          fs.renameSync(tmp, ANSWERS_FILE)
          answerSeq = Math.max(answerSeq, ...Array.from(handled).filter((n) => Number.isFinite(n)))
        }
      } catch (err) {
        if (!err || err.code !== 'ENOENT') log('ingestAnswers FAIL ' + ((err && err.message) || err))
      }
    }

    function ingestForeground() {
      try {
        const fg = JSON.parse(fs.readFileSync(FOREGROUND_FILE, 'utf8'))
        const obj = (fg && typeof fg === 'object') ? fg : { fg }
        if (typeof obj.fg === 'boolean') {
          const was = foreground
          foreground = obj.fg
          if (foreground && !was) delegateAll('foreground')
        }
        if (typeof obj.visible === 'boolean') {
          const was = overlayVisible
          overlayVisible = obj.visible
          visibleAt = Date.now()
          if (!overlayVisible && was) delegateAll('overlay-hidden')
        }
      } catch {}
    }

    function writeToken() {
      try {
        const t = ensureToken()
        let cur = {}
        try { cur = JSON.parse(fs.readFileSync(FOREGROUND_FILE, 'utf8')) || {} } catch {}
        if (typeof cur === 'boolean') cur = { fg: cur }
        if (cur.token === t) return
        cur.token = t
        const tmp = FOREGROUND_FILE + '.host.tmp'
        fs.writeFileSync(tmp, JSON.stringify(cur), 'utf8')
        fs.renameSync(tmp, FOREGROUND_FILE)
      } catch {}
    }

    // ── 设置页路由（同源 + 回环校验） ──
    function isLoopback(hostname) {
      const h = String(hostname || '').toLowerCase().replace(/^\[/, '').replace(/\]$/, '')
      if (!h) return false
      if (h === 'localhost' || h.endsWith('.localhost') || h === '::1') return true
      const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h)
      return !!m && Number(m[1]) === 127 && [m[2], m[3], m[4]].every((x) => Number(x) <= 255)
    }

    function rejectReq(req) {
      try {
        const h = (req && req.headers) || {}
        let host = null
        try { host = new URL('http://' + String(h.host || '')) } catch { return 403 }
        if (!isLoopback(host.hostname)) return 403
        if (String(h['sec-fetch-site'] || '').toLowerCase() === 'cross-site') return 403
        const origin = h.origin
        if (typeof origin === 'string' && origin && origin !== 'null') {
          let o = null
          try { o = new URL(origin) } catch { return 403 }
          if (o.host.toLowerCase() !== host.host.toLowerCase()) return 403
        }
        return null
      } catch { return 403 }
    }

    function sendJson(res, code, body) {
      try {
        res.statusCode = code
        res.setHeader('content-type', 'application/json; charset=utf-8')
        res.setHeader('cache-control', 'no-store')
        res.end(JSON.stringify(body))
      } catch {}
    }

    try {
      root.inject(['webServer'], (ctx) => {
        try {
          root.effect(() => ctx.webServer.register({
            kind: 'exact', path: '/myisland/config.json',
            handler: async (req, res) => {
              const deny = rejectReq(req)
              if (deny) { sendJson(res, deny, { error: 'forbidden' }); return }
              const method = String((req && req.method) || 'GET').toUpperCase()
              if (method === 'GET') { sendJson(res, 200, { cfg: readConfig() }); return }
              if (method !== 'POST') { sendJson(res, 405, { error: 'method' }); return }
              let body = ''
              try {
                for await (const chunk of req) { body += chunk; if (body.length > 8192) throw new Error('too large') }
                const patch = JSON.parse(body || '{}').patch
                if (!patch || typeof patch !== 'object') throw new Error('bad patch')
                const cfg = writeConfig(patch)
                state.flush()
                sendJson(res, 200, { cfg })
              } catch {
                sendJson(res, 400, { error: 'bad request' })
              }
            },
          }), 'myisland: config route')
        } catch (err) { log('routes failed: ' + ((err && err.message) || err)) }
      })
    } catch (err) { log('inject failed: ' + ((err && err.message) || err)) }

    // ── 浮层启动：复用 DSH 的 Electron 运行时 ──
    let child = null
    let lastSpawnAt = 0
    let spawnBackoffUntil = 0

    function ensureRuntime() {
      const exe = path.join(RUNTIME_DIR, path.basename(ELECTRON_EXE))
      const marker = path.join(RUNTIME_DIR, 'resources', 'default_app.asar')
      if (fs.existsSync(exe) && fs.existsSync(marker)) return exe
      try {
        const src = path.dirname(ELECTRON_EXE)
        fs.mkdirSync(path.join(RUNTIME_DIR, 'resources'), { recursive: true })
        const put = (s, d) => {
          try { fs.linkSync(s, d) } catch { try { fs.copyFileSync(s, d) } catch {} }
        }
        for (const name of fs.readdirSync(src)) {
          if (name === 'resources') continue
          const s = path.join(src, name)
          const d = path.join(RUNTIME_DIR, name)
          if (fs.existsSync(d)) continue
          try {
            if (fs.statSync(s).isDirectory()) fs.cpSync(s, d, { recursive: true })
            else put(s, d)
          } catch {}
        }
        put(path.join(src, 'resources', 'default_app.asar'), marker)
        log('runtime prepared: ' + RUNTIME_DIR)
      } catch (err) { log('ensureRuntime FAIL ' + ((err && err.message) || err)) }
      return exe
    }

    function killStaleOverlay() {
      try {
        const o = JSON.parse(fs.readFileSync(OVERLAY_LOCK, 'utf8'))
        if (!o || !Number.isFinite(o.pid) || o.pid === (child && child.pid)) return
        if (o.version === PKG_VERSION) return
        log('killing stale overlay v' + o.version + ' pid=' + o.pid)
        execFile('taskkill', ['/PID', String(o.pid), '/T', '/F'], () => {})
      } catch {}
    }

    function startOverlay() {
      try {
        if (!IS_ELECTRON || !fs.existsSync(OVERLAY_DIR)) { log('skip: isElectron=' + IS_ELECTRON); return }
        if (Date.now() < spawnBackoffUntil) return
        killStaleOverlay()
        const exe = ensureRuntime()
        const env = {}
        for (const [k, v] of Object.entries(process.env)) if (v !== undefined) env[k] = v
        // 宿主带着它，子进程会退化成纯 node（键名大小写不保证）
        for (const k of Object.keys(env)) if (/^electron_run_as_node$/i.test(k)) delete env[k]
        log('spawn ' + exe)
        lastSpawnAt = Date.now()
        child = spawn(exe, [OVERLAY_DIR], { detached: true, stdio: 'ignore', windowsHide: true, env })
        child.on('error', (e) => { log('spawn error: ' + ((e && e.message) || e)); child = null })
        child.on('exit', (code) => {
          log('overlay exited code=' + code + ' after ' + (Date.now() - lastSpawnAt) + 'ms')
          child = null
          if (Date.now() - lastSpawnAt < 5000 && code === 0) {
            spawnBackoffUntil = Date.now() + 60000
            log('overlay backoff 60s (another instance is serving)')
          }
        })
        child.unref()
      } catch (err) { log('startOverlay failed: ' + ((err && err.message) || err)); child = null }
    }

    function stopOverlay() {
      try {
        if (!child || !child.pid) return
        execFile('taskkill', ['/pid', String(child.pid), '/T', '/F'], () => {})
        child = null
      } catch {}
    }

    // ── 注册与心跳 ──
    try {
      disposers.push(root.on('session/event', onEvent))
      disposers.push(root.on('session/disposed', (s) => {
        try { if (s && s.id) state.drop(String(s.id)) } catch {}
      }))
      try {
        disposers.push(root.on('approval/request', approvalAnswerer))
        disposers.push(root.on('user-questions/request', questionAnswerer))
      } catch (err) { log('answerer register failed: ' + ((err && err.message) || err)) }
      try { root.on('session/created', (s) => { if (s && s.id) stats.sessions += 1 }) } catch {}

      // ── 子代理 / 工作流 / 目标（活动模块）──
      try {
        disposers.push(root.on('subagent/start', onSubagentStart))
        disposers.push(root.on('subagent/end', onSubagentEnd))
      } catch (err) { log('subagent listener failed: ' + ((err && err.message) || err)) }
      try {
        disposers.push(root.on('workflow/start', onWorkflowStart))
        disposers.push(root.on('workflow/phase', onWorkflowPhase))
        disposers.push(root.on('workflow/log', onWorkflowLog))
        disposers.push(root.on('workflow/end', onWorkflowEnd))
      } catch (err) { log('workflow listener failed: ' + ((err && err.message) || err)) }
      try {
        disposers.push(root.on('goal/changed', onGoalChanged))
      } catch (err) { log('goal listener failed: ' + ((err && err.message) || err)) }

      state.flush()
      try { fs.watchFile(CONFIG_FILE, { interval: 1000 }, () => { try { state.flush() } catch {} }) } catch {}
      try { fs.watchFile(POS_FILE, { interval: 1000 }, () => {
        try {
          const p = JSON.parse(fs.readFileSync(POS_FILE, 'utf8'))
          if (Number.isFinite(p.x) && Number.isFinite(p.y)) writeConfig({ ui: { position: 'custom' } })
        } catch {}
      }) } catch {}
      try { writeToken(); ingestAnswers(); ingestForeground() } catch {}
      try { fs.watchFile(ANSWERS_FILE, { interval: 1000 }, () => { try { ingestAnswers() } catch {} }) } catch {}
      try { fs.watchFile(FOREGROUND_FILE, { interval: 1000 }, () => { try { ingestForeground() } catch {} }) } catch {}
      if (process.env.MYISLAND_NO_OVERLAY !== '1') startOverlay()
      const beat = setInterval(() => {
        try { state.flush() } catch {}
        try { ingestAnswers() } catch {}
        try { ingestForeground() } catch {}
        try { writeToken() } catch {}
        try { if (pendings.size > 0 && !overlayAlive()) delegateAll('overlay-gone') } catch {}
        try { if (process.env.MYISLAND_NO_OVERLAY !== '1' && !child && state.sessions.size > 0) startOverlay() } catch {}
      }, HEARTBEAT_MS)
      if (beat.unref) beat.unref()
      disposers.push(() => clearInterval(beat))
    } catch (err) { log('register failed: ' + ((err && err.message) || err)) }

    root.effect(() => () => {
      try { delegateAll('unload') } catch {}
      try { fs.unwatchFile(CONFIG_FILE) } catch {}
      try { fs.unwatchFile(POS_FILE) } catch {}
      try { fs.unwatchFile(ANSWERS_FILE) } catch {}
      try { fs.unwatchFile(FOREGROUND_FILE) } catch {}
      try { for (const d of disposers) d() } catch {}
      try { state.dispose() } catch {}
      stopOverlay()
    })
  },
}

function ctxProvide(root, key, value) {
  // 兼容 cordis 的 provide：优先 ctx.provide，失败则挂到 root 上供 inject 使用
  try {
    if (typeof root.provide === 'function') root.provide(key, value, true)
    else if (typeof root.set === 'function') root.set(key, value)
    else root[key] = value
  } catch {
    try { root[key] = value } catch {}
  }
}
