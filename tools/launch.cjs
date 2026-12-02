// 启动器：清除环境中可能存在的 ELECTRON_RUN_AS_NODE，再启动 Electron
// 用法：node tools/launch.js [--smoke | --shot]
'use strict';

const { spawn } = require('child_process');
const path = require('path');

let electronPath = require('electron');
if (typeof electronPath === 'function') electronPath = electronPath(); // 旧版 electron 包导出函数

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

const child = spawn(electronPath, ['.', ...process.argv.slice(2)], {
  stdio: 'inherit',
  env,
  cwd: path.join(__dirname, '..'),
});

child.on('close', (code) => process.exit(code ?? 1));
child.on('error', (err) => {
  console.error('启动 Electron 失败:', err.message);
  process.exit(1);
});
