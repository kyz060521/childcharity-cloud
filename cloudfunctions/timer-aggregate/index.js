/**
 * timer-aggregate：定时触发器（每日 01:05）
 * 1) 聚合前一天的增量到 dailyStats（数据分析模块的数据底座）
 * 2) 清理过期的限流计数与幂等键
 */

const cloud = require('wx-server-sdk');
const shared = require('./shared');

const { COLLECTIONS } = shared.constants;

function dayRange(offsetDays) {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() - offsetDays);
  const start = d;
  const end = new Date(d.getTime() + 86400000);
  return { day: start.toISOString().slice(0, 10), start, end };
}

async function aggregate(db, offsetDays = 1) {
  const store = shared.cloud.createCloudStore(cloud);
  const { day, start, end } = dayRange(offsetDays);
  const range = db.command.gte(start).and(db.command.lt(end));

  const newUsers = await store.count(COLLECTIONS.USER, { createdAt: range });
  const newChildren = await store.count(COLLECTIONS.CHILD, { createdAt: range });
  const newCourses = await store.count(COLLECTIONS.COURSE, { createdAt: range });
  const publishedCourses = await store.count(COLLECTIONS.COURSE, { publishedAt: range });
  const lives = await store.count(COLLECTIONS.LIVE, { startedAt: range });
  const comments = await store.count(COLLECTIONS.COMMENT, { createdAt: range });

  const learning = await db
    .collection(COLLECTIONS.LEARNING)
    .where({ day })
    .limit(1000)
    .get();
  const totalSeconds = learning.data.reduce((s, r) => s + (r.watchSeconds || 0), 0);

  const doc = {
    day,
    newUsers,
    newChildren,
    newCourses,
    publishedCourses,
    lives,
    comments,
    learningSeconds: totalSeconds,
    learningHours: +(totalSeconds / 3600).toFixed(2),
    updatedAt: new Date(),
  };

  const existing = await db.collection(COLLECTIONS.DAILY_STAT).where({ day }).limit(1).get();
  if (existing.data.length) {
    await db.collection(COLLECTIONS.DAILY_STAT).doc(existing.data[0]._id).update({ data: doc });
  } else {
    await db.collection(COLLECTIONS.DAILY_STAT).add({ data: { ...doc, createdAt: new Date() } });
  }
  return doc;
}

async function cleanup(db) {
  const expire = db.command.lt(new Date());
  const r1 = await db.collection(COLLECTIONS.RATE_LIMIT).where({ expireAt: expire }).remove().catch(() => ({ stats: { removed: 0 } }));
  const r2 = await db.collection(COLLECTIONS.IDEMPOTENCY).where({ expireAt: expire }).remove().catch(() => ({ stats: { removed: 0 } }));
  return { rateLimits: r1.stats ? r1.stats.removed : 0, idempotency: r2.stats ? r2.stats.removed : 0 };
}

exports.main = async (event) => {
  try {
    const db = cloud.database();
    const stats = await aggregate(db, (event && event.offsetDays) || 1);
    const cleaned = await cleanup(db);
    return { code: 0, data: { stats, cleaned } };
  } catch (err) {
    console.error('[timer-aggregate] failed', err);
    return { code: 'INTERNAL_ERROR', message: err.message };
  }
};
