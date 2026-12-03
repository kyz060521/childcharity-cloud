/** 审计：管理端与审核类写操作强制留痕（谁、何时、对谁、结果）。 */

const { COLLECTIONS } = require('./constants');

async function write(store, ctx, entry) {
  const doc = {
    action: entry.action,
    actorId: ctx.userId || null,
    actorOpenid: ctx.openid || null,
    actorName: (ctx.nickname || '').slice(0, 64),
    schoolId: ctx.schoolId || null,
    targetType: entry.targetType || '',
    targetId: entry.targetId || null,
    result: entry.result || 'ok',
    detail: entry.detail || null,
    ip: ctx.ip || null,
    userAgent: (ctx.userAgent || '').slice(0, 255),
    createdAt: store.now(),
  };
  await store.collection(COLLECTIONS.AUDIT).add({ data: doc });
  return doc;
}

async function list(store, { action, actorId, page, pageSize }) {
  const where = {};
  if (action) where.action = action;
  if (actorId) where.actorId = actorId;
  const coll = store.collection(COLLECTIONS.AUDIT);
  const total = (await coll.where(where).count()).total;
  const rows = await coll
    .where(where)
    .orderBy('createdAt', 'desc')
    .skip((page - 1) * pageSize)
    .limit(pageSize)
    .get();
  return { items: rows.data, total };
}

module.exports = { list, write };
