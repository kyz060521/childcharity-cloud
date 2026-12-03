/**
 * 路由一致性测试：网关声明的每个动作，都必须在对应域微服务里有实现；
 * 防止"网关接了但服务没实现"的线上 500。
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const { ROUTES } = require('../cloudfunctions/api-gateway/routes');
const userActions = require('../cloudfunctions/svc-user/actions').ACTIONS;
const contentActions = require('../cloudfunctions/svc-content/actions').ACTIONS;
const liveActions = require('../cloudfunctions/svc-live/actions').ACTIONS;
const analyticsActions = require('../cloudfunctions/svc-analytics/actions').ACTIONS;
const adminActions = require('../cloudfunctions/svc-admin/actions').ACTIONS;

const IMPLS = {
  'svc-user': userActions,
  'svc-content': contentActions,
  'svc-live': liveActions,
  'svc-analytics': analyticsActions,
  'svc-admin': adminActions,
};

test('所有网关动作都有域微服务实现', () => {
  const missing = [];
  Object.entries(ROUTES).forEach(([action, route]) => {
    const impl = IMPLS[route.svc];
    assert.ok(impl, `未知微服务 ${route.svc}（动作 ${action}）`);
    if (!impl[action]) missing.push(`${action} → ${route.svc}`);
  });
  assert.deepEqual(missing, []);
});

test('每个域微服务动作都在网关暴露（防止绕过网关的能力黑洞）', () => {
  const orphans = [];
  Object.entries(IMPLS).forEach(([svc, actions]) => {
    Object.keys(actions).forEach((action) => {
      if (!ROUTES[action]) orphans.push(`${svc}:${action}`);
    });
  });
  assert.deepEqual(orphans, []);
});

test('写操作必须标记 write（幂等与审计判定依赖它）', () => {
  const mustWrite = Object.entries(ROUTES).filter(([action]) => /\.(create|update|submit|review|offline|apply|import|bindPhone|track|report|toggle|send|start|end|set|leave)$/.test(action));
  const notMarked = mustWrite.filter(([, route]) => !route.write).map(([action]) => action);
  assert.deepEqual(notMarked, []);
});

test('仅录制回调允许内部调用，其余动作必须是权限点或 OPEN', () => {
  const internalOnly = Object.entries(ROUTES).filter(([, r]) => r.perm === 'INTERNAL_ONLY').map(([a]) => a);
  assert.deepEqual(internalOnly, ['live.recording.callback']);
});
