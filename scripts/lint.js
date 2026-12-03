/**
 * 语法自检：对 shared / cloudfunctions / tests / miniprogram / server-live 下所有 .js 执行 node --check。
 * 不引入 eslint（云函数体积敏感），只保证"不会因语法错误上线崩掉"。
 */

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const root = path.resolve(__dirname, '..');
const TARGETS = ['shared', 'cloudfunctions', 'tests', 'miniprogram-app', 'server-live/src', 'server-live/test', 'scripts'];
const SKIP_DIRS = new Set(['node_modules', 'shared', '_legacy']); // cloudfunctions/*/shared 是同步副本，已被 shared 覆盖

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      walk(full, out);
    } else if (entry.name.endsWith('.js')) {
      out.push(full);
    }
  }
  return out;
}

const files = TARGETS.flatMap((t) => walk(path.join(root, t)));
let failed = 0;

for (const file of files) {
  const res = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (res.status !== 0) {
    failed += 1;
    console.error(`✗ ${path.relative(root, file)}`);
    console.error(res.stderr.trim());
  }
}

console.log(`语法检查：${files.length} 个文件，失败 ${failed} 个`);
process.exit(failed === 0 ? 0 : 1);
