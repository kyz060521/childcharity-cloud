/**
 * 前端契约测试：小程序页面调用的方法必须存在于 utils/api.js，
 * 且 api.js 里声明的每个 action 必须能在网关路由表里查到。
 * 这样「页面 → api → 网关」这条链在改代码时不会悄悄断掉。
 */

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const appDir = path.join(root, 'miniprogram-app');
const apiFile = path.join(appDir, 'utils', 'api.js');
const { ROUTES } = require(path.join(root, 'cloudfunctions', 'api-gateway', 'routes.js'));

const apiSource = fs.readFileSync(apiFile, 'utf8');

/** api.js 中声明的方法名 */
function methodNames() {
  const names = new Set();
  const re = /^\s{2}([a-zA-Z][a-zA-Z0-9]+):/gm;
  let m = re.exec(apiSource);
  while (m) {
    names.add(m[1]);
    m = re.exec(apiSource);
  }
  return names;
}

/** api.js 中被 call('...') 引用的所有 action */
function actionNames() {
  const actions = new Set();
  const re = /call\('([a-zA-Z][a-zA-Z0-9.]+)'/g;
  let m = re.exec(apiSource);
  while (m) {
    actions.add(m[1]);
    m = re.exec(apiSource);
  }
  return actions;
}

function pageFiles() {
  const out = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.js')) out.push(full);
    }
  };
  walk(path.join(appDir, 'pages'));
  return out;
}

test('api.js 里每个 action 都在网关路由表中', () => {
  const missing = Array.from(actionNames()).filter((a) => !ROUTES[a]);
  assert.deepEqual(missing, [], `路由表缺少：${missing.join(', ')}`);
});

test('页面只调用 api.js 里存在的方法', () => {
  const names = methodNames();
  const unknown = [];
  for (const file of pageFiles()) {
    const src = fs.readFileSync(file, 'utf8');
    const re = /api\.([a-zA-Z][a-zA-Z0-9]+)\s*\(/g;
    let m = re.exec(src);
    while (m) {
      if (!names.has(m[1])) unknown.push(`${path.relative(appDir, file)} → api.${m[1]}`);
      m = re.exec(src);
    }
  }
  assert.deepEqual(unknown, [], `页面调用了不存在的方法：\n${unknown.join('\n')}`);
});

test('所有页面都在 app.json 中注册，且四件套齐全', () => {
  const appJson = JSON.parse(fs.readFileSync(path.join(appDir, 'app.json'), 'utf8'));
  const pages = appJson.pages || [];
  assert.ok(pages.length >= 20, `页面数量偏少：${pages.length}`);

  const missingFiles = [];
  for (const p of pages) {
    for (const ext of ['.js', '.wxml', '.json']) {
      const f = path.join(appDir, `${p}${ext}`);
      if (!fs.existsSync(f)) missingFiles.push(`${p}${ext}`);
    }
  }
  assert.deepEqual(missingFiles, [], `缺少页面文件：${missingFiles.join(', ')}`);
});
