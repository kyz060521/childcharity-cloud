const test = require('node:test');
const assert = require('node:assert/strict');
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';

const { ACTIONS } = require('../cloudfunctions/svc-user/actions');
const { MemoryStore } = require('./helpers/memory-store');
const { ROLES, USER_STATUS } = require('../shared/constants');

const ADMIN_S1 = { userId: 'a1', openid: 'a1', roles: [ROLES.SCHOOL_ADMIN], schoolId: 'S1', nickname: '管理员S1' };
const ADMIN_S2 = { userId: 'a2', openid: 'a2', roles: [ROLES.SCHOOL_ADMIN], schoolId: 'S2', nickname: '管理员S2' };

function store() {
  return new MemoryStore({
    user: [
      { _id: 'v1', nickname: '志愿者申请人', phone: '13800000001', roles: [], status: 'active', schoolId: null },
      { _id: 'a1', nickname: '管理员S1', roles: [ROLES.SCHOOL_ADMIN], schoolId: 'S1', status: 'active' },
      { _id: 'c1', nickname: '小明', phone: '13800000002', roles: [ROLES.CHILD], schoolId: 'S1', status: 'active' },
    ],
    schools: [{ _id: 'S1', name: 'S1', code: 'S1', status: 'active' }],
  });
}

test('儿童批量导入，单次上限 500，失败明细回传', async () => {
  const s = store();
  const rows = [
    { name: '张三', grade: '三年级', region: '广西桂林' },
    { name: '李四', grade: '四年级', guardianPhone: '13900000000' },
    { name: '', grade: '二年级' },
  ];
  const res = await ACTIONS['child.import'](s, ADMIN_S1, { rows });
  assert.equal(res.total, 3);
  assert.equal(res.success, 2);
  assert.equal(res.failed, 1);
  assert.equal(res.errors[0].row, 2);
  assert.equal(s.rows('children').length, 2);
  assert.ok(s.rows('children')[0].batchNo);
});

test('导入超过 500 条直接拒绝', async () => {
  const s = store();
  const rows = Array.from({ length: 501 }, (_, i) => ({ name: `儿童${i}` }));
  await assert.rejects(ACTIONS['child.import'](s, ADMIN_S1, { rows }), /最多 500 项/);
});

test('儿童姓名对非管理人员脱敏展示', async () => {
  const s = store();
  s.put('children', 'ch1', { name: '李小明', grade: '三年级', schoolId: 'S1', status: 'active' });
  const volunteer = { userId: 'v1', roles: [ROLES.VOLUNTEER], schoolId: 'S1' };
  const res = await ACTIONS['child.list'](s, volunteer, {});
  assert.equal(res.items[0].name, '李*明');
  assert.equal(res.items[0].guardianPhone, '');
});

test('志愿者申请 → 待审核 → 学院管理员通过 → 激活并授予角色', async () => {
  const s = store();
  const applicant = { userId: 'v1', openid: 'v1', roles: [], schoolId: null, nickname: '申请人' };
  const applied = await ACTIONS['volunteer.apply'](s, applicant, {
    realName: '王五',
    college: '人工智能学院',
    studentNo: '220118001',
    intro: '擅长英语',
    schoolId: 'S1',
  });
  assert.equal(applied.status, 'pending');
  assert.equal(s.find('user', 'v1').status, USER_STATUS.PENDING);

  const reviewed = await ACTIONS['admin.volunteer.review'](s, ADMIN_S1, { id: applied.id, decision: 'approve' });
  assert.equal(reviewed.status, 'approved');
  const user = s.find('user', 'v1');
  assert.equal(user.status, USER_STATUS.ACTIVE);
  assert.ok(user.roles.includes(ROLES.VOLUNTEER));
});

test('跨学院审核志愿者被拒', async () => {
  const s = store();
  const applicant = { userId: 'v1', roles: [], schoolId: null };
  const applied = await ACTIONS['volunteer.apply'](s, applicant, {
    realName: '王五',
    college: '人工智能学院',
    studentNo: '220118001',
    schoolId: 'S1',
  });
  await assert.rejects(ACTIONS['admin.volunteer.review'](s, ADMIN_S2, { id: applied.id, decision: 'approve' }), /不能操作其他学校/);
});

test('重复申请被拒（CONFLICT）', async () => {
  const s = store();
  const applicant = { userId: 'v1', roles: [], schoolId: null };
  await ACTIONS['volunteer.apply'](s, applicant, { realName: '王五', college: 'AI', studentNo: '1', schoolId: 'S1' });
  await assert.rejects(ACTIONS['volunteer.apply'](s, applicant, { realName: '王五', college: 'AI', studentNo: '1', schoolId: 'S1' }), /已有待审核/);
});

test('绑定手机号：重复手机号返回 PHONE_EXISTS', async () => {
  const s = store();
  const ctx = { userId: 'c1', roles: [ROLES.CHILD], schoolId: 'S1' };
  await assert.rejects(ACTIONS['user.bindPhone'](s, ctx, { phone: '13800000001' }), /手机号已存在/);
  const res = await ACTIONS['user.bindPhone'](s, ctx, { phone: '13900000009' });
  assert.equal(res.ok, true);
});

test('平台管理员创建账号：学院管理员必须绑定学校', async () => {
  const s = store();
  const ctx = { userId: 'admin_platform', roles: [ROLES.PLATFORM_ADMIN], schoolId: null };
  await assert.rejects(ACTIONS['admin.account.create'](s, ctx, { role: ROLES.SCHOOL_ADMIN, nickname: '新管理员' }), /必须绑定学校/);
  const res = await ACTIONS['admin.account.create'](s, ctx, { role: ROLES.SCHOOL_ADMIN, nickname: '新管理员', schoolId: 'S1' });
  assert.equal(res.role, ROLES.SCHOOL_ADMIN);
});
