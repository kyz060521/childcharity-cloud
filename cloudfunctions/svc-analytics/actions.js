/**
 * svc-analytics：数据分析微服务（数据分析模块）
 * 儿童端：学习时长 / 观看类别；志愿者端：播放量 / 观看峰值 / 反馈关键词；
 * 管理员端：审核通过率 / 直播次数 / 资源上线量。
 */

const shared = require('./shared');
const { COLLECTIONS, CONTENT_TYPES, RESOURCE_STATUS, LIVE_STATUS, ROLES } = shared.constants;
const { fail } = shared.errors;
const v = shared.validate;
const { requirePermission } = shared.rbac;

function today() {
  return new Date().toISOString().slice(0, 10);
}

async function track(store, ctx, payload) {
  const targetType = v.oneOf(payload.targetType, 'targetType', Object.values(CONTENT_TYPES));
  const targetId = v.str(payload.targetId, 'targetId', { max: 64 });
  const event = v.oneOf(payload.event, 'event', ['play', 'pause', 'complete', 'share', 'enter', 'leave']);
  const durationSec = v.int(payload.durationSec, 'durationSec', { required: false, min: 0, max: 21600 }) || 0;
  await store.collection(COLLECTIONS.VIEW_EVENT).add({
    data: {
      userId: ctx.userId,
      role: (ctx.roles || [])[0] || '',
      schoolId: ctx.schoolId || null,
      targetType,
      targetId,
      event,
      durationSec,
      day: today(),
      createdAt: store.now(),
    },
  });
  return { ok: true };
}

/** 儿童端：总学习时长、最近 7 天分布、观看类别占比 */
async function childOverview(store, ctx) {
  const where = { userId: ctx.userId };
  const rows = await store.list(COLLECTIONS.LEARNING, where, { limit: 500, orderBy: 'updatedAt' });
  const totalSeconds = rows.reduce((s, r) => s + (r.watchSeconds || 0), 0);
  const byCategory = rows.reduce((acc, r) => {
    const k = r.category || '未分类';
    acc[k] = (acc[k] || 0) + (r.watchSeconds || 0);
    return acc;
  }, {});
  const byDay = rows.reduce((acc, r) => {
    acc[r.day] = (acc[r.day] || 0) + (r.watchSeconds || 0);
    return acc;
  }, {});
  return {
    totalSeconds,
    totalHours: +(totalSeconds / 3600).toFixed(2),
    itemCount: rows.length,
    categories: Object.entries(byCategory).map(([name, seconds]) => ({ name, seconds })),
    days: Object.entries(byDay)
      .sort()
      .slice(-7)
      .map(([day, seconds]) => ({ day, seconds })),
  };
}

/** 志愿者端：播放量、观看峰值、反馈关键词（数据分析模块） */
async function volunteerOverview(store, ctx) {
  requirePermission(ctx, 'feedback.read');
  const courses = await store.list(COLLECTIONS.COURSE, { authorId: ctx.userId }, { limit: 200 });
  const lives = await store.list(COLLECTIONS.LIVE, { anchorId: ctx.userId }, { limit: 200 });
  const comments = await store.list(COLLECTIONS.COMMENT, { targetType: CONTENT_TYPES.COURSE, status: 'approved' }, { limit: 200, orderBy: 'createdAt' });
  const ownIds = new Set(courses.map((c) => c._id));
  const ownComments = comments.filter((c) => ownIds.has(c.targetId));

  const keyword = (text) => {
    const tokens = String(text).replace(/[，。！？、,.!?；;：:\s]+/g, ' ').trim().split(' ').filter((t) => t.length >= 2);
    return tokens;
  };
  const freq = {};
  ownComments.forEach((c) => keyword(c.content).forEach((k) => (freq[k] = (freq[k] || 0) + 1)));
  const topKeywords = Object.entries(freq)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([word, count]) => ({ word, count }));

  return {
    courseCount: courses.length,
    publishedCount: courses.filter((c) => c.status === RESOURCE_STATUS.PUBLISHED).length,
    totalPlayCount: courses.reduce((s, c) => s + (c.playCount || 0), 0),
    liveCount: lives.length,
    peakViewers: lives.reduce((m, l) => Math.max(m, l.peakViewers || 0), 0),
    commentCount: ownComments.length,
    topKeywords,
  };
}

/** 管理员端：审核通过率 / 直播次数 / 资源上线量 */
async function schoolOverview(store, ctx) {
  requirePermission(ctx, 'stats.read');
  const schoolId = ctx.roles.includes(ROLES.PLATFORM_ADMIN) && ctx.schoolId ? ctx.schoolId : ctx.schoolId;
  if (!schoolId) throw fail('FORBIDDEN', '账号未绑定学校');
  const base = { schoolId };

  const total = await store.count(COLLECTIONS.COURSE, base);
  const pending = await store.count(COLLECTIONS.COURSE, { ...base, status: RESOURCE_STATUS.PENDING });
  const published = await store.count(COLLECTIONS.COURSE, { ...base, status: RESOURCE_STATUS.PUBLISHED });
  const rejected = await store.count(COLLECTIONS.COURSE, { ...base, status: RESOURCE_STATUS.REJECTED });
  const reviewed = published + rejected;
  const lives = await store.count(COLLECTIONS.LIVE, base);
  const replayPending = await store.count(COLLECTIONS.LIVE, { ...base, status: LIVE_STATUS.REPLAY_PENDING });
  const children = await store.count(COLLECTIONS.CHILD, { schoolId, status: 'active' });

  return {
    schoolId,
    resources: { total, pending, published, rejected },
    approvalRate: reviewed ? +(published / reviewed * 100).toFixed(1) : 0,
    liveCount: lives,
    replayPending,
    childCount: children,
  };
}

/** 平台端：总量与趋势 */
async function platformOverview(store, ctx) {
  requirePermission(ctx, 'stats.read');
  const users = await store.count(COLLECTIONS.USER, {});
  const children = await store.count(COLLECTIONS.CHILD, { status: 'active' });
  const courses = await store.count(COLLECTIONS.COURSE, {});
  const published = await store.count(COLLECTIONS.COURSE, { status: RESOURCE_STATUS.PUBLISHED });
  const lives = await store.count(COLLECTIONS.LIVE, {});
  const pending = await store.count(COLLECTIONS.COURSE, { status: RESOURCE_STATUS.PENDING });
  const stats = await store.list(COLLECTIONS.DAILY_STAT, {}, { orderBy: 'day', order: 'asc', limit: 30 });
  return {
    users,
    children,
    courses,
    published,
    lives,
    pendingReviews: pending,
    trend: stats.map((s) => ({ day: s.day, newUsers: s.newUsers || 0, learningHours: s.learningHours || 0 })),
  };
}

const ACTIONS = {
  'analytics.track': track,
  'analytics.child.overview': childOverview,
  'analytics.volunteer.overview': volunteerOverview,
  'analytics.school.overview': schoolOverview,
  'analytics.platform.overview': platformOverview,
};

module.exports = { ACTIONS };
