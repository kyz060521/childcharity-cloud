/**
 * 限流：云数据库固定窗口计数（无需自建 Redis）。
 * 一次 update(inc) + 一次 get，两次读写在同一条文档上，成本可控。
 */

const { COLLECTIONS } = require('./constants');
const { fail } = require('./errors');

function windowKey(ctx, action, windowSec) {
  const bucket = Math.floor(Date.now() / 1000 / windowSec);
  const who = ctx.openid || ctx.userId || 'anonymous';
  return { id: `${action}:${who}:${bucket}`, who };
}

async function check(store, ctx, action, opts = {}) {
  const { limit = 60, windowSec = 60 } = opts;
  const { id } = windowKey(ctx, action, windowSec);
  const coll = store.collection(COLLECTIONS.RATE_LIMIT);
  let count = 1;

  try {
    const res = await coll.doc(id).update({ data: { count: store.command.inc(1) } });
    if (!res || !res.stats || res.stats.updated === 0) throw new Error('DOC_MISSING');
    const doc = await coll.doc(id).get();
    count = (doc.data && doc.data.count) || 1;
  } catch (e) {
    try {
      await coll.add({ data: { _id: id, count: 1, expireAt: Date.now() + windowSec * 1000 * 2 } });
      count = 1;
    } catch (e2) {
      // 并发 add 冲突：退化读计数，读不到按 1 计（宁可放行也不误杀正常用户）
      const doc = await coll
        .doc(id)
        .get()
        .catch(() => ({ data: null }));
      count = ((doc.data && doc.data.count) || 1) + 1;
    }
  }

  if (count > limit) throw fail('RATE_LIMITED', undefined, { limit, windowSec });
  return { count, limit, windowSec };
}

module.exports = { check, windowKey };
