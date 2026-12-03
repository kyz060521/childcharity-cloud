const test = require('node:test');
const assert = require('node:assert/strict');
const { ACTIONS } = require('../cloudfunctions/svc-content/actions');
const { MemoryStore } = require('./helpers/memory-store');
const { ROLES, RESOURCE_STATUS } = require('../shared/constants');

const VOLUNTEER = { userId: 'v1', openid: 'v1', roles: [ROLES.VOLUNTEER], schoolId: 'S1', nickname: '志愿者A' };
const ADMIN_S1 = { userId: 'a1', openid: 'a1', roles: [ROLES.SCHOOL_ADMIN], schoolId: 'S1', nickname: '管理员S1' };
const ADMIN_S2 = { userId: 'a2', openid: 'a2', roles: [ROLES.SCHOOL_ADMIN], schoolId: 'S2', nickname: '管理员S2' };

function seeded() {
  return new MemoryStore({
    user: [
      { _id: 'v1', nickname: '志愿者A', roles: [ROLES.VOLUNTEER], schoolId: 'S1', status: 'active' },
      { _id: 'a1', nickname: '管理员S1', roles: [ROLES.SCHOOL_ADMIN], schoolId: 'S1', status: 'active' },
    ],
    schools: [{ _id: 'S1', name: 'S1', code: 'S1', status: 'active' }],
  });
}

test('资源生命周期：创作 → 提交 → 同校审核通过 → 上线', async () => {
  const store = seeded();
  const created = await ACTIONS['content.create'](store, VOLUNTEER, {
    title: '思想品德 · 家乡',
    summary: '录播课',
    subjectTags: ['思想品德'],
    coverFileID: 'cloud://cover.png',
    videoFileID: 'cloud://video.mp4',
    durationSec: 600,
  });
  assert.equal(created.status, RESOURCE_STATUS.DRAFT);

  await ACTIONS['content.submit'](store, VOLUNTEER, { id: created.id });
  let doc = store.find('courses', created.id);
  assert.equal(doc.status, RESOURCE_STATUS.PENDING);

  const reviewed = await ACTIONS['content.review'](store, ADMIN_S1, { id: created.id, decision: 'approve' });
  assert.equal(reviewed.status, RESOURCE_STATUS.PUBLISHED);

  doc = store.find('courses', created.id);
  assert.equal(doc.status, RESOURCE_STATUS.PUBLISHED);
  assert.equal(doc.reviewLog.length, 1);
  assert.ok(doc.publishedAt);
});

test('跨学院审核被拒：CROSS_SCHOOL_FORBIDDEN', async () => {
  const store = seeded();
  const created = await ACTIONS['content.create'](store, VOLUNTEER, {
    title: '美育 · 色彩',
    coverFileID: 'cloud://c.png',
    videoFileID: 'cloud://v.mp4',
  });
  await ACTIONS['content.submit'](store, VOLUNTEER, { id: created.id });
  await assert.rejects(
    ACTIONS['content.review'](store, ADMIN_S2, { id: created.id, decision: 'approve' }),
    /不能操作其他学校/,
  );
});

test('驳回必须填写原因', async () => {
  const store = seeded();
  const created = await ACTIONS['content.create'](store, VOLUNTEER, {
    title: '心理健康 · 情绪',
    coverFileID: 'c',
    videoFileID: 'v',
  });
  await ACTIONS['content.submit'](store, VOLUNTEER, { id: created.id });
  await assert.rejects(ACTIONS['content.review'](store, ADMIN_S1, { id: created.id, decision: 'reject' }), /驳回必须填写原因/);
});

test('儿童不能创建资源（FORBIDDEN）', async () => {
  const store = seeded();
  const childCtx = { userId: 'c1', openid: 'c1', roles: [ROLES.CHILD], schoolId: 'S1' };
  await assert.rejects(ACTIONS['content.create'](store, childCtx, { title: 'x', coverFileID: 'c', videoFileID: 'v' }), /没有权限/);
});

test('非 published 资源对儿童不可读（404）', async () => {
  const store = seeded();
  const created = await ACTIONS['content.create'](store, VOLUNTEER, { title: '草稿课', coverFileID: 'c', videoFileID: 'v' });
  await assert.rejects(ACTIONS['content.detail'](store, { userId: 'c1', roles: [ROLES.CHILD] }, { id: created.id }), /数据不存在/);
});

test('学习记录按天累加，不重复建文档', async () => {
  const store = seeded();
  const childCtx = { userId: 'c1', roles: [ROLES.CHILD], schoolId: 'S1' };
  await ACTIONS['learning.report'](store, childCtx, { targetType: 'course', targetId: 'c_1', watchSeconds: 300, category: '思想品德' });
  await ACTIONS['learning.report'](store, childCtx, { targetType: 'course', targetId: 'c_1', watchSeconds: 200, category: '思想品德' });
  const rows = store.rows('learningRecords');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].watchSeconds, 500);
});
