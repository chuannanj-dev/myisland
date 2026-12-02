// MyIsland 宿主配置：文件位置、默认值、原子读写
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'

export const DSH_HOME = process.env.DSH_HOME || path.join(os.homedir(), '.dsh')
export const CONFIG_FILE = path.join(DSH_HOME, 'myisland-config.json')
export const STATE_FILE = path.join(DSH_HOME, 'myisland-state.json')
export const ANSWERS_FILE = path.join(DSH_HOME, 'myisland-answers.json')
export const FOREGROUND_FILE = path.join(DSH_HOME, 'myisland-foreground.json')
export const POS_FILE = path.join(DSH_HOME, 'myisland-pos.json')
export const LOG_FILE = path.join(DSH_HOME, 'myisland-plugin.log')
export const OVERLAY_LOCK = path.join(DSH_HOME, 'myisland-overlay.lock')
export const RUNTIME_DIR = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), '.dsh'), 'myisland-runtime')

export const DEFAULTS = {
  ui: {
    scale: 1,                 // 胶囊缩放
    position: 'top-center',   // top-center | top-right | custom
    showWhen: 'always',       // always | background（仅 DSH 不在前台）
    hideFullscreen: true,     // 全屏应用在前台时自动隐藏
  },
  states: {                   // 显示哪些状态
    thinking: true,
    tool: true,
    approval: true,
    ask: true,
    done: true,
    failed: true,
  },
  bubble: {                   // 审批/提问气泡（在胶囊上直接作答）
    approval: true,
    ask: true,
  },
  features: {                 // 本地功能开关
    mascot: true,
    pomodoro: true,
    media: true,
  },
  holdMs: { done: 3000, failed: 6000 }, // 终态展示时长
}

export function readConfig() {
  try {
    const raw = fs.readFileSync(CONFIG_FILE, 'utf8').replace(/^\uFEFF/, '')
    return { ...structuredClone(DEFAULTS), ...JSON.parse(raw) }
  } catch {
    return structuredClone(DEFAULTS)
  }
}

// 合并写入：只覆盖给出的字段，未知字段忽略，坏文件回默认
export function writeConfig(patch) {
  const cur = readConfig()
  const next = resolve(patch, cur)
  try {
    fs.mkdirSync(DSH_HOME, { recursive: true })
    const tmp = CONFIG_FILE + '.host.tmp'
    fs.writeFileSync(tmp, JSON.stringify(next, null, 2), 'utf8')
    fs.renameSync(tmp, CONFIG_FILE)
  } catch (err) {
    log(`config write FAIL ${(err && err.message) || err}`)
  }
  return next
}

// 浅层合并 patch 到 base（对象字段逐层合并，其余整体替换）
export function resolve(patch, base) {
  const out = structuredClone(base || DEFAULTS)
  if (!patch || typeof patch !== 'object') return out
  for (const [k, v] of Object.entries(patch)) {
    if (v && typeof v === 'object' && !Array.isArray(v) && out[k] && typeof out[k] === 'object' && !Array.isArray(out[k])) {
      out[k] = resolve(v, out[k])
    } else {
      out[k] = v
    }
  }
  return out
}

export function log(msg) {
  try { fs.appendFileSync(LOG_FILE, `${new Date().toISOString()} [${process.pid}] ${msg}\n`) } catch {}
}
