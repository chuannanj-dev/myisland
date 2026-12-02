// 生成经典脚本打包版（Electron loadFile 的 file:// 页面无法用 ES module，
// 浏览器演示仍走原模块版）。运行：node tools/build-renderer.cjs
'use strict'

const fs = require('fs')
const path = require('path')

const R = path.join(__dirname, '..', 'renderer')
const mascot = fs.readFileSync(path.join(R, 'mascot.js'), 'utf8').replace(/export\s+/g, '')
const dsi = fs.readFileSync(path.join(R, 'dsi.js'), 'utf8')
  .replace(/^export\s+/m, '')
  .replace(/^const \$ =[^\n]*\n/m, '') // island.js 已声明 $
const island = fs.readFileSync(path.join(R, 'island.js'), 'utf8').replace(/^import[^\n]*\n/gm, '')
const tabs = fs.readFileSync(path.join(R, 'tabs.js'), 'utf8').replace(/^export\s+/m, '')

const banner = '// MyIsland renderer bundle（自动生成，勿手改；重新生成：node tools/build-renderer.cjs）\n'
fs.writeFileSync(path.join(R, 'bundle.js'), banner + mascot + '\n' + tabs + '\n' + dsi + '\n' + island)

const html = fs.readFileSync(path.join(R, 'index.html'), 'utf8')
const bundled = html.replace(
  '<script type="module" src="island.js"></script>',
  '<script src="bundle.js"></script>',
)
fs.writeFileSync(path.join(R, 'index-bundle.html'), bundled)
console.log('generated renderer/bundle.js + renderer/index-bundle.html')
