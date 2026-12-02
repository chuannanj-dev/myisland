// 渲染层 headless 逻辑测试（jsdom）
// 验证：弹簧动画、视图状态机、媒体、番茄钟、通知横幅、面板开关、音量滚轮
'use strict';

const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'renderer', 'index.html'), 'utf8');

// 去掉 ES module 语法，按经典脚本注入
const mascotSrc = fs.readFileSync(path.join(ROOT, 'renderer', 'mascot.js'), 'utf8')
  .replace(/export\s+/g, '');
const dsiSrc = fs.readFileSync(path.join(ROOT, 'renderer', 'dsi.js'), 'utf8')
  .replace(/^export\s+/m, '')
  .replace(/^const \$ =[^\n]*\n/m, '')
const tabsSrc = fs.readFileSync(path.join(ROOT, 'renderer', 'tabs.js'), 'utf8')
  .replace(/^export\s+/m, '')
const islandSrc = fs.readFileSync(path.join(ROOT, 'renderer', 'island.js'), 'utf8')
  .replace(/^import[^\n]*\n/gm, '');

const errors = [];
const vc = new VirtualConsole();
vc.on('jsdomError', (e) => errors.push('jsdomError: ' + e.message));
vc.on('error', (...a) => errors.push('console.error: ' + a.join(' ')));

const dom = new JSDOM(html, {
  runScripts: 'dangerously',
  pretendToBeVisual: true,
  url: 'http://localhost:4960/',
  virtualConsole: vc,
});

const { window } = dom;
window.onerror = (msg) => errors.push('window.onerror: ' + msg);

// 注入脚本（先 mascot、tabs、dsi，后 island，同一作用域）
window.eval(mascotSrc + '\n' + tabsSrc + '\n' + dsiSrc + '\n' + islandSrc);

const $ = (id) => window.document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let pass = 0;
let fail = 0;
function check(name, cond, extra = '') {
  if (cond) { pass++; console.log(`  ✓ ${name}${extra ? '  (' + extra + ')' : ''}`); }
  else { fail++; console.log(`  ✗ ${name}${extra ? '  (' + extra + ')' : ''}`); }
}

(async () => {
  console.log('== 启动 ==');
  await sleep(700);

  check('时钟显示 HH:MM', /^\d{2}:\d{2}$/.test($('pillTime').textContent), $('pillTime').textContent);
  check('日期含"周"', $('pillDate').textContent.includes('周'), $('pillDate').textContent);
  const idleW = parseFloat($('pill').style.width);
  check('空闲胶囊宽度 ~150', idleW > 140 && idleW < 200, idleW.toFixed(1) + 'px');

  // 问候通知 → 横幅
  console.log('== 通知横幅 ==');
  await sleep(500);
  check('问候横幅展开', $('viewBanner').classList.contains('active'));
  const bannerW = parseFloat($('pill').style.width);
  check('横幅时胶囊变宽', bannerW > 260, bannerW.toFixed(1) + 'px');
  await sleep(3500);
  check('横幅超时自动复原', $('viewIdle').classList.contains('active'));
  const backW = parseFloat($('pill').style.width);
  check('胶囊收缩回空闲宽度', backW < 200, backW.toFixed(1) + 'px');

  console.log('== 面板 ==');
  const pill = $('pill');
  pill.dispatchEvent(new window.MouseEvent('mousedown', { bubbles: true }));
  pill.dispatchEvent(new window.MouseEvent('mouseup', { bubbles: true }));
  check('点击胶囊打开面板', $('panel').classList.contains('open'));
  const mediaTab = [...window.document.querySelectorAll('.tab')].find((t) => t.dataset.tab === 'media');
  mediaTab.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  check('切换媒体页', $('sec-media').classList.contains('active'));

  console.log('== 媒体 ==');
  $('btnPlay').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  check('播放按钮切换为暂停', $('btnPlay').textContent === '⏸', $('btnPlay').textContent);
  check('胶囊切换为媒体视图', $('viewMedia').classList.contains('active'));
  const before = $('tCur').textContent;
  await sleep(1300);
  const after = $('tCur').textContent;
  check('播放进度推进', before !== after, `${before} -> ${after}`);
  $('btnNext').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  check('切歌到第二首', $('mediaTitle').textContent.includes('像素'), $('mediaTitle').textContent);
  $('btnPlay').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));

  console.log('== 番茄钟 ==');
  $('pomoStart').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  check('番茄钟启动', $('pomoStart').textContent === '暂停', $('pomoStart').textContent);
  check('胶囊切换为计时视图', $('viewTimer').classList.contains('active'));
  const t1 = $('pillTimer').textContent;
  await sleep(2100);
  const t2 = $('pillTimer').textContent;
  check('倒计时走动', t1 !== t2, `${t1} -> ${t2}`);
  $('pomoStart').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  check('暂停成功', $('pomoStart').textContent === '继续', $('pomoStart').textContent);

  // 收起面板后再测通知（面板打开时通知直接进列表，不弹横幅——正确行为）
  window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  check('Esc 收起面板', !$('panel').classList.contains('open'));

  console.log('== 通知中心 ==');
  $('btnTestNotify').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  check('通知触发横幅', $('viewBanner').classList.contains('active'));
  const badge = $('notifyBadge').textContent;
  check('通知计数 +1', parseInt(badge, 10) >= 2, 'badge=' + badge);
  const notices = window.document.querySelectorAll('.notice').length;
  check('通知列表渲染', notices >= 2, notices + ' 条');
  await sleep(3600);
  check('横幅复原为空闲视图', $('viewIdle').classList.contains('active'));

  console.log('== 音量滚轮 ==');
  const volBefore = parseInt($('volSlider').value, 10);
  window.document.dispatchEvent(new window.WheelEvent('wheel', { deltaY: 100, bubbles: true }));
  await sleep(60);
  const volAfter = parseInt($('volSlider').value, 10);
  check('滚轮下调音量', volAfter === volBefore - 4, `${volBefore} -> ${volAfter}`);

  console.log('== 团子 ==');
  const moods = window.document.querySelectorAll('.mascot').length;
  check('四只团子渲染', moods === 4, moods + ' 只');
  check('首页心情文案联动', $('homeMood').textContent.length > 0);

  console.log('== 渲染循环稳定 ==');
  await sleep(600);
  const w2 = parseFloat($('pill').style.width);
  check('弹簧收敛到空闲宽度', Math.abs(w2 - 150) < 3, w2.toFixed(1) + 'px');

  console.log('');
  console.log(`结果: ${pass} 通过, ${fail} 失败`);
  if (errors.length) {
    console.log('JS 错误:');
    errors.forEach((e) => console.log('  - ' + e));
  }
  process.exit(fail || errors.length ? 1 : 0);
})().catch((e) => {
  console.error('测试异常:', e);
  process.exit(1);
});
