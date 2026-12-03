process.env.JWT_SECRET = process.env.JWT_SECRET || 'unit-test-secret-32-bytes-length!!';

const test = require('node:test');
const assert = require('node:assert/strict');
const { ACTIONS } = require('../cloudfunctions/svc-user/actions');
const { MemoryStore } = require('./helpers/memory-store');
const { ROLES, USER_STATUS } = require('../shared/constants');
const jwt = require('../shared/jwt');

const PLATFORM = { userId: 'p1', openid: 'p1', roles: [ROLES.PLATFORM_ADMIN], schoolId: null, nickname: '平台管理员' };
const ANON = { userId: 'anon:1.2.3.4', openid: null, roles: [], schoolId: null, nickname: '', ip: '1.2.3.4' };

function seeded() {
  return new MemoryStore({ user: [], schools: [{ _id: 'S1', name: 'S1', code: 'S1' }] });
}

test('建号返回一次性初始口令，登录可换取 JWT', async () => {
  const store = seeded();
  const created = await ACTIONS['admin.account.create'](store, PLATFORM, {
    role: ROLES.SCHOOL_ADMIN,
    nickname: '王老师',
    phone: '13800000001',
    schoolId: 'S1',
  });
  assert.equal(created.initialPassword.length, 8);

  const login = await ACTIONS['auth.login'](store, ANON, { phone: '13800000001', password: created.initialPassword });
  assert.ok(login.token);
  assert.deepEqual(login.roles, [ROLES.SCHOOL_ADMIN]);
  assert.ok(login.permissions.includes('comment.review'));
  const decoded = jwt.verify(login.token, process.env.JWT_SECRET || '');
  assert.equal(decoded.payload.uid, created.id);
});

test('口令错误与账号不存在返回同一错误，避免枚举手机号', async () => {
  const store = seeded();
  await ACTIONS['admin.account.create'](store, PLATFORM, { role: ROLES.VOLUNTEER, nickname: '李同学', phone: '13800000002', password: 'Passw0rd' });
  await assert.rejects(ACTIONS['auth.login'](store, ANON, { phone: '13800000002', password: 'Wrong1234' }), /手机号或密码不正确/);
  await assert.rejects(ACTIONS['auth.login'](store, ANON, { phone: '13900000000', password: 'Wrong1234' }), /手机号或密码不正确/);
});

test('停用账号不能登录；口令强度不足被拒', async () => {
  const store = seeded();
  const created = await ACTIONS['admin.account.create'](store, PLATFORM, { role: ROLES.VOLUNTEER, nickname: '李同学', phone: '13800000003', password: 'Passw0rd' });
  store.find('user', created.id).status = USER_STATUS.DISABLED;
  await assert.rejects(ACTIONS['auth.login'](store, ANON, { phone: '13800000003', password: 'Passw0rd' }), /停用|ACCOUNT_DISABLED/);
  await assert.rejects(
    ACTIONS['admin.account.create'](store, PLATFORM, { role: ROLES.VOLUNTEER, nickname: '短口令', phone: '13800000004', password: '12345678' }),
    /字母/,
  );
});

test('改口令：首次免旧口令，再次修改必须校验旧口令', async () => {
  const store = seeded();
  const created = await ACTIONS['admin.account.create'](store, PLATFORM, { role: ROLES.VOLUNTEER, nickname: '李同学', phone: '13800000005' });
  const userCtx = { userId: created.id, openid: null, roles: [ROLES.VOLUNTEER], schoolId: null, nickname: '李同学' };
  // 初始已有口令，视为已设置，必须带旧口令
  await assert.rejects(ACTIONS['user.password.set'](store, userCtx, { password: 'NewPass12' }), /当前密码不正确/);
  await ACTIONS['user.password.set'](store, userCtx, { password: 'NewPass12', currentPassword: created.initialPassword });
  const login = await ACTIONS['auth.login'](store, ANON, { phone: '13800000005', password: 'NewPass12' });
  assert.ok(login.token);
});
