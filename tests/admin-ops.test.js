const test = require('node:test');
const assert = require('node:assert/strict');
const content = require('../cloudfunctions/svc-content/actions');
const admin = require('../cloudfunctions/svc-admin/actions');
const { MemoryStore } = require('./helpers/memory-store');
const { ROLES, RESOURCE_STATUS, ROLE_PERMISSIONS, PERMISSIONS } = require('../shared/constants');
// 云函数内 require('./shared') 是副本，注入 sdk 必须打到副本这份模块
const adminShared = require('../cloudfunctions/svc-admin/shared');

const CHILD = { userId: 'k1', openid: 'k1', roles: [ROLES.CHILD], schoolId: 'S1', nickname: '小明' };
const VOL = { userId: 'v1', openid: 'v1', roles: [ROLES.VOLUNTEER], schoolId: 'S1', nickname: '志愿者A' };
const VOL_S2 = { userId: 'v2', openid: 'v2', roles: [ROLES.VOLUNTEER], schoolId: 'S2', nickname: '志愿者B' };
const ADMIN_S1 = { userId: 'a1', openid: 'a1', roles: [ROLES.SCHOOL_ADMIN], schoolId: 'S1', nickname: '管理员S1' };
const ADMIN_S2 = { userId: 'a2', openid: 'a2', roles: [ROLES.SCHOOL_ADMIN], schoolId: 'S2', nickname: '管理员S2' };

function seeded() {
  return new MemoryStore({
    courses: [{ _id: 'c1', title: '思想品德 · 家乡', schoolId: 'S1', status: RESOURCE_STATUS.PUBLISHED, subjectTags: ['思想品德'] }],
    schools: [{ _id: 'S1', name: 'S1', code: 'S1' }],
  });
}

test('权限矩阵：学院管理员拥有评论审核，志愿者没有', () => {
  assert.ok(ROLE_PERMISSIONS[ROLES.SCHOOL_ADMIN].includes(PERMISSIONS.COMMENT_REVIEW));
  assert.ok(!ROLE_PERMISSIONS[ROLES.VOLUNTEER].includes(PERMISSIONS.COMMENT_REVIEW));
});

test('评论举报累计 3 次转待审核，进入本学院队列且跨学院不可见', async () => {
  const store = seeded();
  const created = await content.ACTIONS['comment.create'](store, CHILD, { targetType: 'course', targetId: 'c1', content: '讲得真好' });
  assert.equal(store.find('comments', created.id).status, 'approved');

  for (let i = 0; i < 3; i += 1) {
    await content.ACTIONS['comment.report'](store, CHILD, { commentId: created.id, reason: '广告' });
  }
  assert.equal(store.find('comments', created.id).status, 'pending');
  assert.equal(store.find('comments', created.id).reportCount, 3);

  const queueS1 = await content.ACTIONS['admin.comment.list'](store, ADMIN_S1, { status: 'pending' });
  assert.equal(queueS1.total, 1);
  assert.equal(queueS1.items[0].targetTitle, '思想品德 · 家乡');

  const queueS2 = await content.ACTIONS['admin.comment.list'](store, ADMIN_S2, { status: 'pending' });
  assert.equal(queueS2.total, 0);
});

test('评论审核：隐藏后前台列表不再返回，通过后恢复可见', async () => {
  const store = seeded();
  const created = await content.ACTIONS['comment.create'](store, CHILD, { targetType: 'course', targetId: 'c1', content: '第一版' });
  await content.ACTIONS['admin.comment.review'](store, ADMIN_S1, { id: created.id, decision: 'hide', reason: '含联系方式' });
  assert.equal(store.find('comments', created.id).status, 'rejected');
  const list = await content.ACTIONS['comment.list'](store, CHILD, { targetType: 'course', targetId: 'c1' });
  assert.equal(list.total, 0);

  const second = await content.ACTIONS['comment.create'](store, CHILD, { targetType: 'course', targetId: 'c1', content: '第二版' });
  await content.ACTIONS['comment.report'](store, CHILD, { commentId: second.id });
  await content.ACTIONS['admin.comment.review'](store, ADMIN_S1, { id: second.id, decision: 'approve' });
  assert.equal(store.find('comments', second.id).status, 'approved');
});

test('批量审核：同校成功、跨校失败并逐条返回原因', async () => {
  const store = seeded();
  const c1 = await content.ACTIONS['content.create'](store, VOL, { title: '课1', coverFileID: 'a', videoFileID: 'b' });
  const c2 = await content.ACTIONS['content.create'](store, VOL, { title: '课2', coverFileID: 'a', videoFileID: 'b' });
  const c3 = await content.ACTIONS['content.create'](store, VOL_S2, { title: '课3', coverFileID: 'a', videoFileID: 'b' });
  for (const c of [c1, c2, c3]) await content.ACTIONS['content.submit'](store, c === c3 ? VOL_S2 : VOL, { id: c.id });

  const res = await content.ACTIONS['admin.content.batch'](store, ADMIN_S1, { op: 'review', decision: 'approve', ids: [c1.id, c2.id, c3.id] });
  assert.equal(res.success, 2);
  assert.equal(res.failed.length, 1);
  assert.equal(res.failed[0].id, c3.id);
  assert.equal(store.find('courses', c1.id).status, RESOURCE_STATUS.PUBLISHED);
  assert.equal(store.find('courses', c3.id).status, RESOURCE_STATUS.PENDING);
});

test('批量驳回必须带原因，否则整批逐条失败', async () => {
  const store = seeded();
  const c1 = await content.ACTIONS['content.create'](store, VOL, { title: '课1', coverFileID: 'a', videoFileID: 'b' });
  await content.ACTIONS['content.submit'](store, VOL, { id: c1.id });
  const res = await content.ACTIONS['admin.content.batch'](store, ADMIN_S1, { op: 'review', decision: 'reject', ids: [c1.id] });
  assert.equal(res.success, 0);
  assert.ok(res.failed[0].message.includes('原因'));
});

test('云存储文件换临时链接：cloud:// 走 SDK，直链原样返回', async () => {
  const store = seeded();
  const contentShared = require('../cloudfunctions/svc-content/shared');
  contentShared.cloud.setSdk({
    getTempFileURL: async ({ fileList }) => ({ fileList: fileList.map((f) => ({ fileID: f, tempFileURL: `https://cdn.example.com/${f.split('/').pop()}` })) }),
  });
  const temp = await content.ACTIONS['content.asset.url'](store, CHILD, { fileID: 'cloud://env/file/video.mp4' });
  assert.equal(temp.url, 'https://cdn.example.com/video.mp4');
  assert.equal(temp.temp, true);
  const direct = await content.ACTIONS['content.asset.url'](store, CHILD, { fileID: 'https://cdn.example.com/a.mp4' });
  assert.equal(direct.url, 'https://cdn.example.com/a.mp4');
  assert.equal(direct.temp, false);
});

test('报表导出：生成 CSV 上传云存储并返回 fileID，无权限账号被拒', async () => {
  const store = seeded();
  adminShared.cloud.setSdk({ uploadFile: async ({ cloudPath }) => ({ fileID: `cloud://${cloudPath}` }) });
  const res = await admin.ACTIONS['admin.report.export'](store, ADMIN_S1, { type: 'resources' });
  assert.equal(res.type, 'resources');
  assert.ok(res.rows >= 1);
  assert.ok(res.fileID.startsWith('cloud://reports/S1/resources-'));
  assert.ok(res.bytes > 0);

  await assert.rejects(admin.ACTIONS['admin.report.export'](store, CHILD, { type: 'resources' }), /权限/);
});
