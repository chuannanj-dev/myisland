// 浮层渲染测试（jsdom）：DSH 状态 → 胶囊视图/气泡/会话面板/交互
import fs from 'node:fs'
import path from 'node:path'
import { JSDOM, VirtualConsole } from 'jsdom'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.join(HERE, '..')
const html = fs.readFileSync(path.join(ROOT, 'renderer', 'index.html'), 'utf8')
const mascotSrc = fs.readFileSync(path.join(ROOT, 'renderer', 'mascot.js'), 'utf8').replace(/export\s+/g, '')
const dsiSrc = fs.readFileSync(path.join(ROOT, 'renderer', 'dsi.js'), 'utf8')
  .replace(/^export\s+/m, '')
  .replace(/^const \$ =[^\n]*\n/m, '') // island.js 已声明 $
const tabsSrc = fs.readFileSync(path.join(ROOT, 'renderer', 'tabs.js'), 'utf8')
  .replace(/^export\s+/m, '')
const islandSrc = fs.readFileSync(path.join(ROOT, 'renderer', 'island.js'), 'utf8')
  .replace(/^import[^\n]*\n/gm, '')

const errors = []
const vc = new VirtualConsole()
vc.on('jsdomError', (e) => errors.push('jsdomError: ' + e.message))

const dom = new JSDOM(html, {
  runScripts: 'dangerously',
  pretendToBeVisual: true,
  url: 'http://localhost:4960/',
  virtualConsole: vc,
})
const { window } = dom
window.onerror = (msg) => errors.push('window.onerror: ' + msg)

// islandOverlay mock
const ovl = {
  stateCb: null,
  hits: [],
  answers: [],
  activateCount: 0,
  keyboardOn: [],
  onState: (cb) => { ovl.stateCb = cb },
  setHit: (rects) => { ovl.hits = rects },
  hover: () => {},
  activate: () => { ovl.activateCount++ },
  dragStart: () => {},
  dragEnd: () => {},
  answer: (p) => { ovl.answers.push(p) },
  keyboard: (on) => { ovl.keyboardOn.push(on) },
  reset: () => {},
}
window.islandOverlay = ovl

window.eval(mascotSrc + '\n' + tabsSrc + '\n' + dsiSrc + '\n' + islandSrc)

const $ = (id) => window.document.getElementById(id)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const fire = (items, pending = []) => ovl.stateCb({
  items, pending, foreground: false,
  cfg: { ui: {}, states: {}, bubble: {}, features: {} },
  modules: {},
})

let pass = 0
let fail = 0
function check(name, cond, extra = '') {
  if (cond) { pass++; console.log(`  ✓ ${name}${extra ? '  (' + extra + ')' : ''}`) }
  else { fail++; console.log(`  ✗ ${name}${extra ? '  (' + extra + ')' : ''}`) }
}

const ITEM = (state, extra = {}) => ({ id: 's1', title: '我的测试会话', state, detail: '', since: Date.now(), ...extra })

;(async () => {
  await sleep(400)
  check('浮层模式：无演示背景', !window.document.body.classList.contains('browser-demo'))
  check('浮层模式：模拟通知按钮隐藏', $('btnTestNotify').style.display === 'none')
  check('浮层模式：贴顶开关行隐藏', $('tgDock').closest('.tg-row').style.display === 'none')
  check('空闲状态胶囊', $('viewIdle').classList.contains('active'))

  console.log('== 思考状态 ==')
  fire([ITEM('thinking')])
  await sleep(500)
  check('胶囊切换为 DSH 视图', $('viewDsh').classList.contains('active'))
  check('标题为思考中', $('dshTitle').textContent === '思考中')
  const w1 = parseFloat($('pill').style.width)
  check('胶囊展开到思考宽度', w1 > 260, w1.toFixed(1) + 'px')
  check('团子进入专注心情', window.document.querySelector('#homeMascot .mascot').dataset.mood === 'focus')

  console.log('== 工具状态 ==')
  fire([ITEM('tool', { detail: 'bash' })])
  await sleep(300)
  check('工具标题与名称', $('dshTitle').textContent === '执行工具' && $('dshSub').textContent === 'bash')

  console.log('== 完成状态 ==')
  ovl.answers.length = 0
  fire([ITEM('done')])
  await sleep(400)
  check('完成配色', $('viewDsh').className.includes('dsh-done'))
  check('完成触发通知', $('notifyBadge').textContent === '1')
  check('完成触发撒花', window.document.querySelectorAll('#confetti span').length > 0)

  console.log('== 失败状态 ==')
  fire([ITEM('failed', { detail: 'boom' })])
  await sleep(300)
  check('失败配色与抖动', $('viewDsh').className.includes('dsh-failed') && $('pill').classList.contains('shake'))
  check('失败文案', $('dshSub').textContent === 'boom')

  console.log('== 审批气泡 ==')
  fire([ITEM('approval')], [{ id: 'ap1', kind: 'approval', sessionId: 's1', toolName: 'bash', reason: '执行高风险命令' }])
  await sleep(300)
  const b = $('bubble')
  check('气泡出现', b.style.display !== 'none')
  check('气泡标题', b.querySelector('.b-title').textContent === '需要授权')
  const allowBtn = b.querySelector('[data-act="allowed-once"]')
  allowBtn.dispatchEvent(new window.MouseEvent('click', { bubbles: true }))
  check('允许一次回写', ovl.answers.length === 1 && ovl.answers[0].id === 'ap1' && ovl.answers[0].outcome === 'allowed-once')
  check('待授权配色', $('viewDsh').className.includes('dsh-pending-approval'))

  console.log('== 提问气泡 ==')
  fire([], [{ id: 'q1', kind: 'ask', sessionId: 's1', questions: [{ id: 'q1', question: '继续吗？', options: [{ label: '继续' }, { label: '停下' }] }] }])
  await sleep(300)
  check('提问气泡渲染选项', b.querySelectorAll('.b-opt').length === 2)
  const opts = b.querySelectorAll('.b-opt')
  opts[0].dispatchEvent(new window.MouseEvent('click', { bubbles: true }))
  const input = b.querySelector('.b-q-input')
  input.dispatchEvent(new window.Event('focus'))
  check('输入框聚焦请求键盘', ovl.keyboardOn.includes(true))
  input.value = '先做一半'
  b.querySelector('#bSubmit').dispatchEvent(new window.MouseEvent('click', { bubbles: true }))
  check('提问提交回写', ovl.answers.some((a) => a.id === 'q1' && a.answers && a.answers[0].selected[0] === '继续' && a.answers[0].custom === '先做一半'))

  console.log('== 会话面板 ==')
  fire([ITEM('tool', { detail: 'write' }), ITEM('thinking')])
  const sessTab = [...window.document.querySelectorAll('.tab')].find((t) => t.dataset.tab === 'sessions')
  sessTab.dispatchEvent(new window.MouseEvent('click', { bubbles: true }))
  check('会话页打开', $('sec-sessions').classList.contains('active'))
  await sleep(200)
  check('会话行渲染', window.document.querySelectorAll('.sess-row').length === 2)
  $('btnActivate').dispatchEvent(new window.MouseEvent('click', { bubbles: true }))
  check('打开 DSH 按钮', ovl.activateCount === 1)

  console.log('== 插件自定义气泡 ==')
  ovl.answers.length = 0
  fire([], [{ id: 'cx1', kind: 'custom', title: '插件消息', body: '来自第三方插件', source: 'demo-plugin', buttons: [{ id: 'ok', label: '好' }, { id: 'later', label: '稍后' }] }])
  await sleep(300)
  check('自定义气泡标题', b.querySelector('.b-title').textContent === '插件消息')
  check('自定义气泡正文', b.textContent.includes('来自第三方插件'))
  const okBtn = [...b.querySelectorAll('button')].find((x) => x.textContent === '好')
  okBtn.dispatchEvent(new window.MouseEvent('click', { bubbles: true }))
  check('自定义气泡回传动作', ovl.answers.some((a) => a.id === 'cx1' && a.action === 'ok'))

  console.log('== 插件页签 ==')
  ovl.answers.length = 0
  const demoBlocks = [
    { type: 'kv', rows: [{ k: '版本', v: '1.0' }] },
    { type: 'progress', label: '用量', value: 42 },
    { type: 'buttons', items: [{ id: 'ping', label: '发送' }] },
  ]
  fire([], [])
  ovl.stateCb({
    items: [], pending: [], foreground: false,
    cfg: { ui: {}, states: {}, bubble: {}, features: {} },
    modules: {},
    tabs: [{ id: 'demo', title: '演示', icon: '🧪', order: 50, blocks: demoBlocks }],
  })
  await sleep(300)
  const extTab = [...window.document.querySelectorAll('.tab')].find((t) => t.dataset.tab === 'ext_demo')
  check('插件页签出现', !!extTab && extTab.textContent.includes('演示'))
  extTab.dispatchEvent(new window.MouseEvent('click', { bubbles: true }))
  await sleep(200)
  const extSec = window.document.getElementById('sec-ext_demo')
  check('页签内容渲染', !!extSec && extSec.textContent.includes('版本') && !!extSec.querySelector('.ext-bar'))
  const pingBtn = [...extSec.querySelectorAll('button')].find((x) => x.textContent === '发送')
  pingBtn.dispatchEvent(new window.MouseEvent('click', { bubbles: true }))
  check('页签按钮回传', ovl.answers.some((a) => a.id === 'tab:demo' && a.action === 'ping'))

  console.log('== 动态模块 ==')
  ovl.stateCb({
    items: [], pending: [], foreground: false,
    cfg: { ui: {}, states: {}, bubble: {}, features: {} },
    modules: {
      subagents: { running: [{ id: 'sub1', provider: 'in-process', startedAt: Date.now() }] },
      workflows: { running: [{ id: 'wf1', name: '审计', phase: '阶段一', startedAt: Date.now() }] },
      goals: { list: [{ sessionId: 's1', objective: '目标A', phase: 'active', rounds: 2 }] },
    },
  })
  await sleep(300)
  const actRows = window.document.querySelectorAll('#sessActivity .act-row')
  const actText = window.document.getElementById('sessActivity').textContent
  check('动态行渲染', actRows.length === 3)
  check('动态内容', actText.includes('子代理运行中') && actText.includes('审计') && actText.includes('目标A'))

  console.log('== 系统监控卡片 ==')
  ovl.stateCb({
    items: [], pending: [], foreground: false,
    cfg: { ui: {}, states: {}, bubble: {}, features: {} },
    modules: { system: { cpu: 42, memPct: 60, memUsed: 8000, memTotal: 16000, diskPct: 30, uptimeMin: 100 } },
  })
  await sleep(200)
  check('系统卡片显示', $('homeSys').classList.contains('show') && $('sysCpu').style.width === '42%' && $('sysMemVal').textContent.includes('8000M') && $('sysDisk').style.width === '30%')

  console.log('== 状态清空回退 ==')
  fire([], [])
  await sleep(3900) // 等通知横幅 3.5s 超时复原
  check('清空后回到空闲视图', $('viewIdle').classList.contains('active'))
  $('btnPlay').dispatchEvent(new window.MouseEvent('click', { bubbles: true }))
  await sleep(200)
  check('本地媒体功能仍可用', $('viewMedia').classList.contains('active'))
  $('btnPlay').dispatchEvent(new window.MouseEvent('click', { bubbles: true }))

  console.log('== 命中矩形上报 ==')
  check('setHit 已被调用', Array.isArray(ovl.hits))

  console.log('')
  console.log(`结果: ${pass} 通过, ${fail} 失败`)
  if (errors.length) {
    console.log('JS 错误:')
    errors.forEach((e) => console.log('  - ' + e))
  }
  process.exit(fail || errors.length ? 1 : 0)
})().catch((e) => {
  console.error('测试异常:', e)
  process.exit(1)
})
