// 宿主插件逻辑测试（mock cordis root + 临时 DSH_HOME）
// 验证：事件→状态文件、TTL、审批/提问应答者（气泡→决定→回写）、
// token 防伪、前台委托、中止取消、超时委托与 dispose。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const TMP = path.join(HERE, '..', '.test-dsh')
process.env.DSH_HOME = TMP
process.env.MYISLAND_BUBBLE_MS = '8000' // 主流程用长窗口，超时测试临时改短
process.env.MYISLAND_NO_OVERLAY = '1'

fs.rmSync(TMP, { recursive: true, force: true })
fs.mkdirSync(TMP, { recursive: true })

const { default: plugin } = await import('../lib/index.js')
const { STATE_FILE, FOREGROUND_FILE, ANSWERS_FILE, CONFIG_FILE, readConfig, writeConfig } = await import('../lib/config.js')

let pass = 0
let fail = 0
function check(name, cond, extra = '') {
  if (cond) { pass++; console.log(`  ✓ ${name}${extra ? '  (' + extra + ')' : ''}`) }
  else { fail++; console.log(`  ✗ ${name}${extra ? '  (' + extra + ')' : ''}`) }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const bump = (f) => { try { fs.utimesSync(f, new Date(), new Date()) } catch {} }

function readState() {
  try { return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')) } catch { return null }
}
function writeForeground(obj) {
  // 模拟真实浮层：保留宿主下发的 token，只更新自己的字段
  let cur = {}
  try { cur = JSON.parse(fs.readFileSync(FOREGROUND_FILE, 'utf8')) || {} } catch {}
  if (typeof cur === 'boolean') cur = {}
  const next = { fg: false, visible: false, ...cur, ...obj }
  if (!next.token) next.token = cur.token || ''
  fs.writeFileSync(FOREGROUND_FILE, JSON.stringify(next), 'utf8')
  bump(FOREGROUND_FILE)
}
function writeAnswers(arr) {
  fs.writeFileSync(ANSWERS_FILE, JSON.stringify(arr), 'utf8')
  bump(ANSWERS_FILE)
}

function makeRoot() {
  const listeners = new Map()
  const cleanups = []
  const services = {}
  return {
    services,
    listeners,
    on: (ev, cb) => {
      const arr = listeners.get(ev) || []
      arr.push(cb)
      listeners.set(ev, arr)
      return () => {}
    },
    emit: (ev, ...args) => {
      for (const cb of Array.from(listeners.get(ev) || [])) {
        try { cb(...args) } catch (e) { console.log('listener error', ev, e.message) }
      }
    },
    get: () => null,
    inject: () => {},
    effect: (fn) => { cleanups.push(fn); return () => {} },
    provide: (k, v) => { services[k] = v },
    set: (k, v) => { services[k] = v },
    cleanupAll: () => cleanups.forEach((fn) => {
      try { const c = fn(); if (typeof c === 'function') c() } catch {}
    }),
  }
}

const root = makeRoot()
plugin.apply(root)

const S1 = { id: 's1', name: '测试会话' }
const ev = (type, data) => ({ type, data })
const approvalFn = root.listeners.get('approval/request')[0]
const questionFn = root.listeners.get('user-questions/request')[0]
const disposedFn = root.listeners.get('session/disposed')[0]

console.log('== 事件 → 状态 ==')
root.emit('session/created', S1)
root.emit('session/event', S1, ev('turn/start', { turn: 1 }))
let st = readState()
check('心跳已写状态文件', !!st && !!st.at && st.v === 1)
check('思考状态', st && st.items[0] && st.items[0].state === 'thinking')

root.emit('session/event', S1, ev('tool/call', { name: 'bash', arguments: '{}' }))
st = readState()
check('工具状态', st.items[0].state === 'tool' && st.items[0].detail === 'bash')

root.emit('session/event', S1, ev('tool/result', { message: {}, error: { name: 'TimeoutError', code: 'ETIMEDOUT' } }))
st = readState()
check('工具出错回到思考', st.items[0].state === 'thinking' && st.items[0].detail === 'TimeoutError')

root.emit('session/event', S1, ev('turn/end', { turn: 1, reason: { kind: 'completed' } }))
st = readState()
check('完成状态', st.items[0].state === 'done')
check('统计模块', st.modules && st.modules.stats && st.modules.stats.turns === 1 && st.modules.stats.tools === 1)
check('扩展服务已提供', root.services.myisland && typeof root.services.myisland.registerModule === 'function')

console.log('== 配置读写 ==')
writeConfig({ ui: { scale: 1.5 }, bubble: { approval: false } })
const cfg = readConfig()
check('配置合并写入', cfg.ui.scale === 1.5 && cfg.bubble.approval === false && cfg.bubble.ask === true)
writeConfig({ ui: { scale: 1 }, bubble: { approval: true } }) // 恢复气泡开关

console.log('== 终态 TTL ==')
await sleep(1100)
st = readState()
check('完成后 1 秒仍在', st.items.length === 1)
await sleep(2400)
st = readState()
check('完成 3.5 秒后消失', st.items.length === 0)

console.log('== 浮层不可见时直接委托 ==')
let called0 = 0
const p0 = approvalFn(
  { agent: { id: 's1' }, toolName: 'bash', signal: { addEventListener: () => {} } },
  async () => { called0++; return 'unavailable' },
)
check('浮层不可见 → 官方卡片', (await p0) === 'unavailable' && called0 === 1)

console.log('== 审批气泡 ==')
writeForeground({ fg: false, visible: true, token: '' })
await sleep(1100) // 等 watchFile 触发 ingestForeground

let delegated1 = false
const p1 = approvalFn(
  { agent: { id: 's1' }, toolName: 'bash', reason: '执行高风险命令', signal: { addEventListener: () => {} } },
  async () => { delegated1 = true; return 'unavailable' },
)
check('气泡接管（未立即 next）', delegated1 === false)
st = readState()
const pend = st.pending[0]
check('pending 已入状态文件', !!pend && pend.kind === 'approval' && pend.toolName === 'bash')
check('pending 不带 token 明文', pend.token === undefined)
check('会话状态变为等待授权', st.items.some((it) => it.state === 'approval'))

const token = JSON.parse(fs.readFileSync(FOREGROUND_FILE, 'utf8')).token
check('宿主已下发 token', typeof token === 'string' && token.length > 0)

// 错误 token：应被忽略
writeAnswers([{ seq: Date.now() + 1, id: pend.id, outcome: 'allowed-once', token: 'wrong' }])
await sleep(1100)
let settled1 = false
p1.then(() => { settled1 = true })
await sleep(120)
check('错误 token 被拒绝', settled1 === false)

// 正确 token：允许一次
writeAnswers([{ seq: Date.now() + 100000, id: pend.id, outcome: 'allowed-once', token }])
await sleep(1100)
const v1 = await p1
check('气泡决定回写（allowed-once）', v1 === 'allowed-once')
st = readState()
check('作答后 pending 清空', st.pending.length === 0)
check('作答后回到思考', st.items[0] && st.items[0].state === 'thinking')

console.log('== 气泡超时委托 ==')
process.env.MYISLAND_BUBBLE_MS = '300'
let delegated2 = false
const p2 = approvalFn(
  { agent: { id: 's1' }, toolName: 'bash', signal: { addEventListener: () => {} } },
  async () => { delegated2 = true; return 'unavailable' },
)
const v2 = await p2
check('超时后转官方卡片', delegated2 === true && v2 === 'unavailable')
process.env.MYISLAND_BUBBLE_MS = '8000'

console.log('== 前台时直接委托 ==')
writeForeground({ fg: true, visible: true, token })
await sleep(1100)
let called3 = 0
const p3 = approvalFn(
  { agent: { id: 's1' }, toolName: 'bash', signal: { addEventListener: () => {} } },
  async () => { called3++; return 'unavailable' },
)
check('前台时不拦截', (await p3) === 'unavailable' && called3 === 1)
writeForeground({ fg: false, visible: true, token })
await sleep(1100)

console.log('== 提问气泡 ==')
const p4 = questionFn(
  {
    agent: { id: 's1' },
    questions: [{ id: 'q1', question: '继续吗？', options: [{ label: '继续' }, { label: '停下' }] }],
    signal: { addEventListener: () => {} },
  },
  async () => ({ answers: [] }),
)
await sleep(200)
st = readState()
const pendQ = st.pending[0]
check('提问 pending 已入文件', !!pendQ && pendQ.kind === 'ask' && pendQ.questions.length === 1)
const token2 = JSON.parse(fs.readFileSync(FOREGROUND_FILE, 'utf8')).token
writeAnswers([{ seq: Date.now() + 200000, id: pendQ.id, answers: [{ id: 'q1', selected: ['继续'] }], token: token2 }])
await sleep(1100)
const v4 = await p4
check('提问决定回写', v4 && v4.answers && v4.answers[0] && v4.answers[0].selected[0] === '继续')

console.log('== 中止取消 ==')
const sig = { cb: null, addEventListener: (type, cb) => { sig.cb = cb }, fire: () => sig.cb && sig.cb() }
const p5 = approvalFn({ agent: { id: 's1' }, toolName: 'bash', signal: sig }, async () => 'unavailable')
sig.fire()
const v5 = await p5
check('signal 中止 → cancelled', v5 === 'cancelled')

console.log('== 第三方气泡（pushBubble）==')
const svc = root.services.myisland
let outside = null
const handle = svc.pushBubble(
  { title: '第三方消息', body: '来自另一个插件', source: 'demo-plugin', buttons: [{ id: 'ok', label: '知道了', style: 'primary' }, { id: 'no', label: '忽略' }] },
  { onAnswer: (p) => { outside = p } },
)
await sleep(150)
st = readState()
const cp = st.pending[0]
check('自定义气泡已入状态文件', !!cp && cp.kind === 'custom' && cp.buttons.length === 2 && handle.id === cp.id)
const token3 = JSON.parse(fs.readFileSync(FOREGROUND_FILE, 'utf8')).token
writeAnswers([{ seq: Date.now() + 300000, id: cp.id, action: 'ok', token: 'bad' }])
await sleep(1100)
check('自定义气泡错误 token 拒绝', outside === null)
writeAnswers([{ seq: Date.now() + 400000, id: cp.id, action: 'ok', token: token3 }])
await sleep(1100)
check('自定义气泡回传 onAnswer', !!outside && outside.action === 'ok')
st = readState()
check('自定义气泡关闭', st.pending.length === 0)
let timedOut = null
svc.pushBubble({ title: '超时气泡', ttl: 1200 }, { onAnswer: (p) => { timedOut = p } })
await sleep(1800)
check('自定义气泡超时回调', !!timedOut && timedOut.action === 'timeout')

console.log('== 插件面板页签 ==')
const demoBlocks = [
  { type: 'kv', rows: [{ k: '版本', v: '1.0' }] },
  { type: 'progress', label: '用量', value: 42 },
  { type: 'buttons', items: [{ id: 'ping', label: '发送' }] },
]
const tabActions = []
const tabHandle = svc.registerTab(
  { id: 'demo', title: '演示', icon: '🧪' },
  { refresh: () => demoBlocks, onAction: (action) => tabActions.push(action) },
)
await sleep(150)
st = readState()
check('页签已入状态文件', Array.isArray(st.tabs) && st.tabs.some((t) => t.id === 'demo' && t.title === '演示' && t.blocks.length === 3))
const token4 = JSON.parse(fs.readFileSync(FOREGROUND_FILE, 'utf8')).token
writeAnswers([{ seq: Date.now() + 500000, id: 'tab:demo', action: 'ping', token: token4 }])
await sleep(1100)
check('页签动作回传 onAction', tabActions[0] === 'ping')
tabHandle.remove()
await sleep(150)
st = readState()
check('页签可移除', !(st.tabs || []).some((t) => t.id === 'demo'))

console.log('== 子代理 / 工作流 / 目标模块 ==')
root.emit('subagent/start', { id: 'sub1', parentSessionId: 's1', provider: 'in-process', local: true })
await sleep(120)
st = readState()
check('子代理运行中', st.modules.subagents.running.length === 1 && st.modules.subagents.running[0].id === 'sub1')
root.emit('subagent/end', { id: 'sub1', result: { stopReason: 'completed' } })
await sleep(120)
st = readState()
check('子代理结束移除', st.modules.subagents.running.length === 0)
root.emit('workflow/start', { id: 'wf1', meta: { name: '审计', description: '全库审计' } })
root.emit('workflow/phase', { id: 'wf1' }, '阶段一')
root.emit('workflow/log', { id: 'wf1' }, '正在扫描')
await sleep(120)
st = readState()
const wf = st.modules.workflows.running[0]
check('工作流运行中', !!wf && wf.name === '审计' && wf.phase === '阶段一' && wf.log === '正在扫描')
root.emit('workflow/end', { id: 'wf1' }, { stopReason: 'error' })
await sleep(120)
st = readState()
check('工作流结束移除', st.modules.workflows.running.length === 0)
root.emit('goal/changed', { agent: { id: 's1' }, change: { operation: 'create', goal: { objective: '把网站做完', phase: 'active', roundsStarted: 2 } } })
await sleep(120)
st = readState()
check('目标模块', st.modules.goals.list.length === 1 && st.modules.goals.list[0].objective === '把网站做完' && st.modules.goals.list[0].rounds === 2)
root.emit('goal/changed', { agent: { id: 's1' }, change: { operation: 'clear' } })
await sleep(120)
st = readState()
check('目标清空', st.modules.goals.list.length === 0)

console.log('== 系统监控模块 ==')
st = readState()
const sysm = st.modules.system || {}
check('系统模块存在', !!st.modules.system)
check('CPU/内存数值有效', Number.isFinite(sysm.cpu) && sysm.cpu >= 0 && sysm.cpu <= 100 && sysm.memTotal > 0 && sysm.memPct >= 0 && sysm.memPct <= 100)
check('磁盘占用有效', Number.isFinite(sysm.diskPct) && sysm.diskPct >= 0 && sysm.diskPct <= 100)

console.log('== session/disposed ==')
root.emit('session/event', S1, ev('turn/start', { turn: 2 }))
await sleep(120)
st = readState()
check('再次思考中', st.items.length === 1 && st.items[0].state === 'thinking')
disposedFn(S1)
await sleep(120)
st = readState()
check('会话销毁后移除', st.items.length === 0)

console.log('== dispose ==')
root.cleanupAll()
check('dispose 无异常', true)

console.log('')
console.log(`结果: ${pass} 通过, ${fail} 失败`)
fs.rmSync(TMP, { recursive: true, force: true })
process.exit(fail ? 1 : 0)
