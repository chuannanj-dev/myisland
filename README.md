# MyIsland · 灵动岛

**一枚常驻 Windows 桌面顶端的胶囊形工具岛** —— 灵感来自 GitHub 上的灵动岛开源项目
（[FLOAT](https://github.com/Sahaj1207/FLOAT) 与 [灵屿 LingYu](https://github.com/whureww/dynamic-island)），
并在架构上借鉴 [dsh-island-overlay](https://github.com/Vayne-bit/dsh-island)（DSH 事件 → 状态文件 → 置顶浮层）。

两种形态，同一套渲染层：

| 形态 | 说明 |
|------|------|
| **DSH 插件模式**（推荐） | 胶囊显示**真实的 DSH 状态**：思考 / 执行工具 / 等待授权 / 等待回答 / 完成 / 失败；**审批与提问可以直接在胶囊上作答**（DSH 不在前台也能批准），点击胶囊把 DSH 拉回前台 |
| **独立桌面版** | 不接 DSH 的玩具模式：媒体卡片 / 番茄钟 / 模拟通知 / 团子宠物，`npm start` 即用 |

## ✨ 功能

| 模块 | 说明 |
|------|------|
| 🏝️ 常驻胶囊 | 置顶透明窗、**点击穿透**（只有胶囊/面板/气泡接收鼠标），DSH 不在前台也实时可见 |
| 🤖 DSH 状态 | 监听 `session/event`（turn / tool / approval / turn-end）与 `agent` 事件，实时映射为胶囊状态与配色 |
| 🛡️ 气泡审批 | `approval/request` 与 `user-questions/request` 应答者：后台时气泡接管，允许一次 / 拒绝 / 转官方卡片；**token 防伪 + 可见性心跳 + 超时兜底**，浮层不可见时绝不拦截 |
| 🧈 弹簧动画 | 自研弹簧物理驱动胶囊形变（思考/工具/审批/完成各有宽度与配色） |
| 🐱 猫耳团子 | SVG 程序化绘制：瞳孔跟随鼠标、随机眨眼、7 种心情（专注/冒汗/开心/难过/好奇…）随 DSH 状态联动 |
| 🍅 番茄钟 | 25/5 轮转、胶囊倒计时圆环、最后 5 分钟团子冒汗、完成撒花 + 提示音 |
| 🎵 媒体卡片 | 3 首原创演示曲、渐变封面、频谱可视化、同步歌词、进度拖拽 |
| 💬 通知 | 模拟通知横幅 3.5 秒 + 通知中心；DSH 完成/失败/审批也会进入通知 |
| 🤖 活动模块 | 会话页「动态」区：运行中的**子代理**、**工作流**（阶段/日志尾行）、**目标**进度 |
| 📊 系统监控 | 面板首页 CPU / 内存 / 磁盘占用卡片（2 秒采样） |
| ⚙️ 可配置 | 位置（顶部居中 / 右上 / 拖拽记忆）、缩放、显示时机、各状态开关、气泡开关、全屏自动隐藏（插件页设置卡片） |
| 🧩 扩展点 | 其他插件 `inject: ['myisland']` 可注册功能模块、面板页签与自定义气泡（见下方 API） |

## 🧩 插件扩展 API

其他 DSH 插件声明 `inject: ['myisland']` 即可接入灵动岛（显示 + 轻交互）：

```js
export const inject = ['myisland']
export function apply(ctx) {
  const island = ctx.myisland

  // 1) 面板页签：JSON 规格渲染，按钮/列表项的动作回传 onAction
  const tab = island.registerTab(
    {
      id: 'demo', title: '演示', icon: '🧪', order: 50,
      blocks: [
        { type: 'text', text: '来自插件的面板页签' },
        { type: 'kv', rows: [{ k: '版本', v: '1.0.0' }] },
        { type: 'progress', label: '用量', value: 42, hint: '42%' },
        { type: 'buttons', items: [{ id: 'refresh', label: '刷新', style: 'primary' }] },
        { type: 'list', items: [{ icon: '📦', title: '项目 A', sub: '运行中', action: 'open:a' }] },
      ],
    },
    {
      refresh: () => [/* 每次状态推送前调用，返回最新 blocks */],
      onAction: (action, entry) => { /* 'refresh' / 'open:a' ... */ },
    },
  )
  tab.remove() // 卸载页签

  // 2) 气泡：胶囊下方弹出插件自己的消息，按钮点击回传 onAnswer
  island.pushBubble(
    { title: '插件消息', body: '任务已完成', source: 'demo-plugin', buttons: [{ id: 'ok', label: '知道了', style: 'primary' }], ttl: 60000 },
    { onAnswer: (p) => { /* { action: 'ok' | 'timeout' | 'closed' } */ } },
  )

  // 3) 数据模块：任意 JSON 写入状态文件 modules.<name>（浮层可消费）
  island.registerModule('my-data', (out) => { out.hello = 'world'; return out })
}
```

安全性：页签动作与气泡答复都走 `answers` 文件 + 宿主下发 token 校验，浮层 20 秒可见性心跳失效即不再拦截审批。

## 🚀 安装为 DSH 插件

```powershell
# 链接安装（指向本项目文件夹，改代码即生效）
& "$env:LOCALAPPDATA\Programs\DeepSeek Harness\resources\runtime\cli\bin\dsh.cmd" plugin --profile desktop add link:D:\Project\myisland

# 或从 GitHub 安装（仓库公开后）
dsh plugin --profile desktop add github:chuannanj-dev/myisland

# 或从 npm（发布后）
dsh plugin --profile desktop add myisland
```

装完**重启 DSH**（托盘退出再打开），胶囊就会出现在屏幕顶部。插件页 → MyIsland 灵动岛 → 设置卡片可调全部参数。

## 🖥️ 独立桌面版

```powershell
npm install          # 首次运行会自动下载 Electron（或复用缓存）
npm start            # 顶部置顶胶囊（玩具模式）
npm run web          # 浏览器演示 http://127.0.0.1:4960/
```

## ✅ 测试

```powershell
npm test             # 三套测试：演示模式 26 项 + 宿主插件 45 项 + 浮层渲染 36 项
```

宿主插件测试用 mock cordis root 验证：事件→状态文件、终态 TTL、审批/提问气泡的
token 防伪、错误 token 拒绝、超时转官方卡片、前台不拦截、signal 中止、第三方气泡回传、
面板页签动作、子代理/工作流/目标模块、系统监控采样、dispose。
CI（`.github/workflows/test.yml`）在 Windows 上跑同样三套测试，并校验 `renderer/bundle.js` 与源码同步。

## 🔧 维护与发布

- **改了渲染层源码**（`renderer/mascot.js` / `dsi.js` / `island.js`）后，务必运行
  `npm run build:renderer` 重新生成 `renderer/bundle.js` 与 `index-bundle.html`
  （Electron 的 file:// 页面不能用 ES module，浮层和桌面版加载的是打包版）。
- **本地生效**：本项目是 `link:` 安装，改完代码重启 DSH 即加载新版本。
- **发布到 npm**（让所有人可用 `dsh plugin add myisland`）：
  ```powershell
  npm pack            # 先检查打包文件清单
  npm publish
  ```
- **从 GitHub 安装**（仓库公开后）：
  ```powershell
  dsh plugin --profile desktop add github:<你的用户名>/myisland
  ```
- 发布前检查：`npm test` 全绿、`npm run build:renderer` 已执行、版本号已更新（`package.json` 的 `version`）。


## 🏗️ 架构

```text
DSH 主进程
  └─ lib/index.js（宿主插件）
       ├─ 监听 session/event、approval/request、user-questions/request
       ├─ 会话状态 + 气泡视图 → ~/.dsh/myisland-state.json（原子写，3 秒心跳）
       ├─ 气泡决定 ← ~/.dsh/myisland-answers.json（token 校验回写）
       ├─ 设置页路由 /myisland/config.json（回环 + 同源校验）
       └─ spawn 浮层（复用 DSH 的 Electron 运行时，镜像到 %LOCALAPPDATA%\myisland-runtime）
浮层（独立 Electron 进程）
  └─ overlay/main.js + renderer/（400ms 轮询状态 → 胶囊/面板/气泡渲染）
```

关键设计（与 dsh-island-overlay 同源的取舍）：

- **零依赖**：宿主插件与浮层都不依赖第三方 npm 包；浮层复用 DSH 安装目录里的 Electron（硬链接镜像，同盘不占空间）
- **原子文件通信**：状态/答案/前台可见性都走「写 tmp → rename」，两个进程各用各的 tmp
- **气泡安全三件套**：宿主下发随机 token（决定必须带回）、浮层 20 秒可见性心跳（崩了立即交回官方卡片）、30 分钟超时兜底
- **终态 TTL**：done 3 秒 / failed 6 秒消失，宿主定时器 + `stateAt` 浮层自愈双保险

## 📂 目录

```text
myisland/
├─ lib/                # 宿主插件：index.js（事件/气泡/页签/浮层拉起）、state.js、config.js
├─ overlay/            # 浮层 Electron 应用：main.js、preload.js、watch/activate.ps1
├─ renderer/           # 共享渲染层：island.js（状态机+弹簧）、dsi.js（DSH 适配）、
│  │                   #   tabs.js（插件页签渲染）、mascot.js（团子）
│  ├─ bundle.js        # 经典脚本打包版（file:// 下 ES module 受 CORS 限制，Electron 用它）
│  └─ index-bundle.html
├─ main.cjs/preload.cjs# 独立桌面版 Electron 入口
├─ tools/              # 测试（domtest/plugintest/dsitest）、serve、launch、build-renderer
├─ cordis.patch.yml    # DSH 插件补丁
└─ locale/ + icon.svg  # 插件页元数据与图标
```

## 📄 许可与致谢

MIT License。本项目为独立实现，不包含参考项目代码；架构思路（事件→状态文件→浮层轮询、
运行时镜像、气泡应答链路）借鉴 dsh-island-overlay 的公开设计。演示曲目与歌词为原创虚构内容。
