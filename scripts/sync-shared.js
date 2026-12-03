/**
 * 把 shared/ 同步到每个云函数目录。
 * 微信云函数上传时只打包函数自身目录，无法 require 上层目录，因此采用"同步共享内核"方案。
 * 用法：node scripts/sync-shared.js（部署与单测前自动执行）
 */

const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const sharedDir = path.join(root, 'shared');
const functionsDir = path.join(root, 'cloudfunctions');

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const from = path.join(src, entry.name);
    const to = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDir(from, to);
    else fs.copyFileSync(from, to);
  }
}

function main() {
  if (!fs.existsSync(functionsDir)) throw new Error('cloudfunctions 目录不存在');
  const funcs = fs
    .readdirSync(functionsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name);

  for (const fn of funcs) {
    const dest = path.join(functionsDir, fn, 'shared');
    fs.rmSync(dest, { recursive: true, force: true });
    copyDir(sharedDir, dest);
  }
  console.log(`shared 已同步到 ${funcs.length} 个云函数：${funcs.join(', ')}`);
}

main();
