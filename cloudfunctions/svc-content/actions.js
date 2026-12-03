/**
 * svc-content：资源管理微服务（资源管理模块）
 * 资源生命周期：创作(draft) → 提交审核(pending) → 学院管理员审核(published/rejected) → 下架(offline)
 * 同步承载评论/收藏/学习记录（资源侧交互数据）。
 */

const shared = require('./shared');
const { COLLECTIONS, CONTENT_TYPES, RESOURCE_STATUS, SUBJECTS } = shared.constants;
const { PERMISSIONS } = shared.constants;
const { fail } = shared.errors;
const v = shared.validate;
const { build, normalize } = shared.pagination;
const { requirePermission, requireSameSchool } = shared.rbac;
const audit = shared.audit;

const MAX = { TITLE: 60, SUMMARY: 300, TAG: 3 };

/** 内容安全检测：云调用 msgSecCheck，未开通时降级放行但标注 riskCheck=skipped */
async function textRisk(content) {
  try {
    // eslint-disable-next-line global-require
    const cloud = require('wx-server-sdk');
    await cloud.openapi.security.msgSecCheck({ content });
    return { pass: true };
  } catch (e) {
    if (e && e.errCode === 87014) return { pass: false, reason: '内容含违规信息' };
    return { pass: true, skipped: true };
  }
}

async function contentList(store, ctx, payload) {
  const { skip, limit, page, pageSize } = normalize(payload);
  const where = { status: RESOURCE_STATUS.PUBLISHED };
  if (payload.subject) {
    v.oneOf(payload.subject, 'subject', SUBJECTS);
    where.subjectTags = store.command.in ? store.command.in([payload.subject]) : payload.subject;
  }
  if (payload.schoolId) where.schoolId = payload.schoolId;
  const total = await store.count(COLLECTIONS.COURSE, where);
  const rows = await store.list(COLLECTIONS.COURSE, where, { orderBy: 'publishedAt', skip, limit });
  return build(rows.map(toListItem), total, { page, pageSize });
}

function toListItem(c) {
  return {
    id: c._id,
    title: c.title,
    summary: c.summary || '',
    subjectTags: c.subjectTags || [],
    coverFileID: c.coverFileID || '',
    videoFileID: c.videoFileID || '',
    durationSec: c.durationSec || 0,
    playCount: c.playCount || 0,
    favoriteCount: c.favoriteCount || 0,
    authorName: c.authorName || '',
    publishedAt: c.publishedAt || null,
  };
}

async function contentDetail(store, ctx, payload) {
  const id = v.str(payload.id, 'id', { max: 64 });
  const doc = await store.get(COLLECTIONS.COURSE, id);
  if (!doc) throw fail('NOT_FOUND');
  const isOwner = doc.authorId === ctx.userId;
  const canRead = doc.status === RESOURCE_STATUS.PUBLISHED || isOwner || ctx.roles.includes('school_admin') || ctx.roles.includes('platform_admin');
  if (!canRead) throw fail('NOT_FOUND');
  await store.collection(COLLECTIONS.COURSE).doc(id).update({ data: { playCount: store.command.inc(1) } }).catch(() => null);
  return { ...doc, videoUrl: doc.videoFileID, coverUrl: doc.coverFileID };
}

async function contentMy(store, ctx, payload) {
  requirePermission(ctx, PERMISSIONS.RESOURCE_WRITE);
  const { skip, limit, page, pageSize } = normalize(payload);
  const where = { authorId: ctx.userId };
  if (payload.status) where.status = v.oneOf(payload.status, 'status', Object.values(RESOURCE_STATUS));
  const total = await store.count(COLLECTIONS.COURSE, where);
  const rows = await store.list(COLLECTIONS.COURSE, where, { skip, limit });
  return build(rows.map((c) => ({ ...toListItem(c), status: c.status, rejectReason: c.rejectReason || null })), total, { page, pageSize });
}

async function contentCreate(store, ctx, payload) {
  requirePermission(ctx, PERMISSIONS.RESOURCE_WRITE);
  const title = v.str(payload.title, 'title', { max: MAX.TITLE });
  const summary = v.str(payload.summary, 'summary', { required: false, max: MAX.SUMMARY }) || '';
  const tags = v.array(payload.subjectTags, 'subjectTags', { max: MAX.TAG });
  tags.forEach((t, i) => v.oneOf(t, `subjectTags[${i}]`, SUBJECTS));
  const coverFileID = v.str(payload.coverFileID, 'coverFileID', { max: 512 });
  const videoFileID = v.str(payload.videoFileID, 'videoFileID', { max: 512 });
  const durationSec = v.int(payload.durationSec, 'durationSec', { required: false, min: 0, max: 7200 }) || 0;
  const schoolId = payload.schoolId || ctx.schoolId;
  if (!schoolId) throw fail('BAD_REQUEST', '缺少学校');

  const doc = {
    title,
    summary,
    subjectTags: tags,
    coverFileID,
    videoFileID,
    durationSec,
    status: RESOURCE_STATUS.DRAFT,
    authorId: ctx.userId,
    authorName: ctx.nickname || '',
    schoolId,
    playCount: 0,
    peakViewers: 0,
    favoriteCount: 0,
    reviewLog: [],
    createdAt: store.now(),
    updatedAt: store.now(),
    publishedAt: null,
  };
  const res = await store.collection(COLLECTIONS.COURSE).add({ data: doc });
  return { id: res._id, status: doc.status };
}

async function contentUpdate(store, ctx, payload) {
  const id = v.str(payload.id, 'id', { max: 64 });
  const doc = await store.get(COLLECTIONS.COURSE, id);
  if (!doc) throw fail('NOT_FOUND');
  if (doc.authorId !== ctx.userId) throw fail('FORBIDDEN', '只能编辑自己创作的内容');
  if (![RESOURCE_STATUS.DRAFT, RESOURCE_STATUS.REJECTED].includes(doc.status)) throw fail('RESOURCE_STATE_INVALID', '当前状态不可编辑');

  const patch = {};
  ['title', 'summary', 'coverFileID', 'videoFileID'].forEach((k) => {
    const val = v.str(payload[k], k, { required: false, max: k === 'summary' ? MAX.SUMMARY : 512 });
    if (val !== undefined) patch[k] = val;
  });
  if (payload.subjectTags !== undefined) {
    const tags = v.array(payload.subjectTags, 'subjectTags', { max: MAX.TAG });
    tags.forEach((t, i) => v.oneOf(t, `subjectTags[${i}]`, SUBJECTS));
    patch.subjectTags = tags;
  }
  if (payload.durationSec !== undefined) patch.durationSec = v.int(payload.durationSec, 'durationSec', { min: 0, max: 7200 });
  if (!Object.keys(patch).length) throw fail('BAD_REQUEST', '没有需要更新的字段');
  await store.collection(COLLECTIONS.COURSE).doc(id).update({ data: { ...patch, updatedAt: store.now() } });
  return { ok: true };
}

async function contentSubmit(store, ctx, payload) {
  requirePermission(ctx, PERMISSIONS.RESOURCE_SUBMIT);
  const id = v.str(payload.id, 'id', { max: 64 });
  const doc = await store.get(COLLECTIONS.COURSE, id);
  if (!doc) throw fail('NOT_FOUND');
  if (doc.authorId !== ctx.userId) throw fail('FORBIDDEN', '只能提交自己的作品');
  if (![RESOURCE_STATUS.DRAFT, RESOURCE_STATUS.REJECTED].includes(doc.status)) throw fail('RESOURCE_STATE_INVALID');
  if (!doc.videoFileID) throw fail('BAD_REQUEST', '缺少视频文件');
  await store.collection(COLLECTIONS.COURSE).doc(id).update({ data: { status: RESOURCE_STATUS.PENDING, submittedAt: store.now(), updatedAt: store.now() } });
  await audit.write(store, ctx, { action: 'content.submit', targetType: 'course', targetId: id });
  return { ok: true, status: RESOURCE_STATUS.PENDING };
}

/** 学院管理员审核：审核本学院视频内容 */
async function contentReview(store, ctx, payload) {
  requirePermission(ctx, PERMISSIONS.RESOURCE_REVIEW);
  const id = v.str(payload.id, 'id', { max: 64 });
  const decision = v.oneOf(payload.decision, 'decision', ['approve', 'reject']);
  const reason = v.str(payload.reason, 'reason', { required: false, max: 200 });
  if (decision === 'reject' && !reason) throw fail('BAD_REQUEST', '驳回必须填写原因');

  const doc = await store.get(COLLECTIONS.COURSE, id);
  if (!doc) throw fail('NOT_FOUND');
  if (doc.status !== RESOURCE_STATUS.PENDING) throw fail('RESOURCE_STATE_INVALID', '该资源不在待审核状态');
  requireSameSchool(ctx, doc.schoolId);

  const entry = {
    reviewerId: ctx.userId,
    reviewerName: ctx.nickname || '',
    decision,
    reason: reason || null,
    at: new Date().toISOString(),
  };
  const log = Array.isArray(doc.reviewLog) ? doc.reviewLog.concat([entry]) : [entry];
  const status = decision === 'approve' ? RESOURCE_STATUS.PUBLISHED : RESOURCE_STATUS.REJECTED;
  await store.collection(COLLECTIONS.COURSE).doc(id).update({
    data: {
      status,
      rejectReason: decision === 'reject' ? reason : null,
      reviewLog: log,
      publishedAt: decision === 'approve' ? store.now() : null,
      updatedAt: store.now(),
    },
  });
  await audit.write(store, ctx, { action: `content.${decision}`, targetType: 'course', targetId: id, detail: { reason } });
  return { ok: true, status };
}

async function contentOffline(store, ctx, payload) {
  requirePermission(ctx, PERMISSIONS.RESOURCE_OFFLINE);
  const id = v.str(payload.id, 'id', { max: 64 });
  const doc = await store.get(COLLECTIONS.COURSE, id);
  if (!doc) throw fail('NOT_FOUND');
  if (doc.status !== RESOURCE_STATUS.PUBLISHED) throw fail('RESOURCE_STATE_INVALID');
  requireSameSchool(ctx, doc.schoolId);
  await store.collection(COLLECTIONS.COURSE).doc(id).update({ data: { status: RESOURCE_STATUS.OFFLINE, offlineAt: store.now(), offlineReason: v.str(payload.reason, 'reason', { required: false, max: 200 }) || null } });
  await audit.write(store, ctx, { action: 'content.offline', targetType: 'course', targetId: id });
  return { ok: true, status: RESOURCE_STATUS.OFFLINE };
}

async function commentCreate(store, ctx, payload) {
  const targetType = v.oneOf(payload.targetType, 'targetType', Object.values(CONTENT_TYPES));
  const targetId = v.str(payload.targetId, 'targetId', { max: 64 });
  const content = v.str(payload.content, 'content', { max: 300 });
  const risk = await textRisk(content);
  if (!risk.pass) throw fail('BAD_REQUEST', risk.reason);

  const doc = {
    targetType,
    targetId,
    userId: ctx.userId,
    nickname: ctx.nickname || '',
    avatarUrl: '',
    content,
    parentId: payload.parentId || null,
    replyToNickname: payload.replyToNickname || null,
    status: 'approved',
    likeCount: 0,
    riskCheck: risk.skipped ? 'skipped' : 'passed',
    createdAt: store.now(),
  };
  const res = await store.collection(COLLECTIONS.COMMENT).add({ data: doc });
  return { id: res._id };
}

async function commentList(store, ctx, payload) {
  const targetType = v.oneOf(payload.targetType, 'targetType', Object.values(CONTENT_TYPES));
  const targetId = v.str(payload.targetId, 'targetId', { max: 64 });
  const { skip, limit, page, pageSize } = normalize({ page: payload.page, pageSize: payload.pageSize || 20 });
  const where = { targetType, targetId, parentId: null, status: 'approved' };
  const total = await store.count(COLLECTIONS.COMMENT, where);
  const roots = await store.list(COLLECTIONS.COMMENT, where, { orderBy: 'createdAt', order: 'desc', skip, limit });
  const ids = roots.map((r) => r._id);
  const replies = ids.length
    ? (await store.collection(COLLECTIONS.COMMENT).where({ parentId: store.command.in(ids), status: 'approved' }).limit(100).get()).data
    : [];
  const grouped = replies.reduce((acc, r) => {
    (acc[r.parentId] = acc[r.parentId] || []).push(r);
    return acc;
  }, {});
  return build(
    roots.map((r) => ({ ...r, replies: (grouped[r._id] || []).map((x) => ({ id: x._id, nickname: x.nickname, content: x.content, createdAt: x.createdAt })) })),
    total,
    { page, pageSize },
  );
}

async function favoriteToggle(store, ctx, payload) {
  const targetType = v.oneOf(payload.targetType, 'targetType', Object.values(CONTENT_TYPES));
  const targetId = v.str(payload.targetId, 'targetId', { max: 64 });
  const where = { userId: ctx.userId, targetType, targetId };
  const existing = await store.collection(COLLECTIONS.FAVORITE).where(where).limit(1).get();
  const coll = targetType === CONTENT_TYPES.COURSE ? COLLECTIONS.COURSE : COLLECTIONS.LIVE;
  if (existing.data.length) {
    await store.collection(COLLECTIONS.FAVORITE).doc(existing.data[0]._id).remove();
    await store.collection(coll).doc(targetId).update({ data: { favoriteCount: store.command.inc(-1) } }).catch(() => null);
    return { favorited: false };
  }
  await store.collection(COLLECTIONS.FAVORITE).add({ data: { ...where, createdAt: store.now() } });
  await store.collection(coll).doc(targetId).update({ data: { favoriteCount: store.command.inc(1) } }).catch(() => null);
  return { favorited: true };
}

async function favoriteList(store, ctx, payload) {
  const { skip, limit, page, pageSize } = normalize(payload);
  const where = { userId: ctx.userId };
  const total = await store.count(COLLECTIONS.FAVORITE, where);
  const rows = await store.list(COLLECTIONS.FAVORITE, where, { skip, limit });
  const courseIds = rows.filter((r) => r.targetType === CONTENT_TYPES.COURSE).map((r) => r.targetId);
  const courses = courseIds.length
    ? (await store.collection(COLLECTIONS.COURSE).where({ _id: store.command.in(courseIds) }).get()).data
    : [];
  const map = courses.reduce((acc, c) => ({ ...acc, [c._id]: c }), {});
  return build(rows.map((r) => ({ ...r, course: map[r.targetId] ? toListItem(map[r.targetId]) : null })), total, { page, pageSize });
}

/** 学习记录上报：儿童学习时长/观看类别 */
async function learningReport(store, ctx, payload) {
  const targetType = v.oneOf(payload.targetType, 'targetType', Object.values(CONTENT_TYPES));
  const targetId = v.str(payload.targetId, 'targetId', { max: 64 });
  const watchSeconds = v.int(payload.watchSeconds, 'watchSeconds', { min: 0, max: 21600 });
  const category = v.str(payload.category, 'category', { required: false, max: 32 }) || null;
  const position = v.int(payload.position, 'position', { required: false, min: 0, max: 21600 }) || 0;

  const day = new Date().toISOString().slice(0, 10);
  const where = { userId: ctx.userId, targetType, targetId, day };
  const existing = await store.collection(COLLECTIONS.LEARNING).where(where).limit(1).get();
  if (existing.data.length) {
    await store.collection(COLLECTIONS.LEARNING).doc(existing.data[0]._id).update({
      data: { watchSeconds: store.command.inc(watchSeconds), position, category, updatedAt: store.now() },
    });
  } else {
    await store.collection(COLLECTIONS.LEARNING).add({
      data: { ...where, watchSeconds, position, category, schoolId: ctx.schoolId || null, createdAt: store.now(), updatedAt: store.now() },
    });
  }
  return { ok: true };
}

/** 举报评论：累计举报数，达到阈值自动转为待审核（先隐藏，等管理员处理） */
async function commentReport(store, ctx, payload) {
  const commentId = v.str(payload.commentId, 'commentId', { max: 64 });
  const reason = v.str(payload.reason, 'reason', { required: false, max: 100 }) || null;
  const comment = await store.get(COLLECTIONS.COMMENT, commentId);
  if (!comment) throw fail('NOT_FOUND');
  const reportCount = (comment.reportCount || 0) + 1;
  const patch = { reportCount, lastReportReason: reason, updatedAt: store.now() };
  if (reportCount >= 3 && comment.status === 'approved') patch.status = 'pending';
  await store.collection(COLLECTIONS.COMMENT).doc(commentId).update({ data: patch });
  return { ok: true, reportCount, status: patch.status || comment.status };
}

/** 评论审核队列：管理员看本学院资源下的评论（内容治理） */
async function adminCommentList(store, ctx, payload) {
  requirePermission(ctx, PERMISSIONS.COMMENT_REVIEW);
  const { skip, limit, page, pageSize } = normalize(payload);
  const status = payload.status ? v.oneOf(payload.status, 'status', ['pending', 'approved', 'rejected']) : 'pending';
  const where = { status };

  // 评论表没有 schoolId，靠目标资源反查，逐条过滤学院维度
  const all = await store.list(COLLECTIONS.COMMENT, where, { orderBy: 'createdAt', order: 'desc', skip: 0, limit: 200 });
  const courseIds = all.filter((c) => c.targetType === CONTENT_TYPES.COURSE).map((c) => c.targetId);
  const liveIds = all.filter((c) => c.targetType === CONTENT_TYPES.LIVE).map((c) => c.targetId);
  const [courses, lives] = await Promise.all([
    courseIds.length ? store.collection(COLLECTIONS.COURSE).where({ _id: store.command.in(courseIds) }).get() : { data: [] },
    liveIds.length ? store.collection(COLLECTIONS.LIVE).where({ _id: store.command.in(liveIds) }).get() : { data: [] },
  ]);
  const targets = {};
  courses.data.forEach((c) => (targets[c._id] = { title: c.title, schoolId: c.schoolId }));
  lives.data.forEach((l) => (targets[l._id] = { title: l.title, schoolId: l.schoolId }));

  const isPlatform = ctx.roles.includes('platform_admin');
  const scoped = all.filter((c) => {
    const t = targets[c.targetId];
    if (!t) return false;
    return isPlatform || (ctx.schoolId && t.schoolId === ctx.schoolId);
  });

  const rows = scoped.slice(skip, skip + limit).map((c) => ({
    id: c._id,
    targetType: c.targetType,
    targetId: c.targetId,
    targetTitle: (targets[c.targetId] || {}).title || '',
    nickname: c.nickname || '',
    content: c.content,
    reportCount: c.reportCount || 0,
    lastReportReason: c.lastReportReason || null,
    status: c.status,
    createdAt: c.createdAt,
  }));
  return build(rows, scoped.length, { page, pageSize });
}

/** 评论审核：通过=保留，隐藏=从列表剔除并通知（合规红线） */
async function adminCommentReview(store, ctx, payload) {
  requirePermission(ctx, PERMISSIONS.COMMENT_REVIEW);
  const id = v.str(payload.id, 'id', { max: 64 });
  const decision = v.oneOf(payload.decision, 'decision', ['approve', 'hide']);
  const comment = await store.get(COLLECTIONS.COMMENT, id);
  if (!comment) throw fail('NOT_FOUND');

  const coll = comment.targetType === CONTENT_TYPES.COURSE ? COLLECTIONS.COURSE : COLLECTIONS.LIVE;
  const target = await store.get(coll, comment.targetId);
  if (target) requireSameSchool(ctx, target.schoolId);

  await store.collection(COLLECTIONS.COMMENT).doc(id).update({
    data: {
      status: decision === 'approve' ? 'approved' : 'rejected',
      reviewNote: v.str(payload.reason, 'reason', { required: false, max: 200 }) || null,
      reviewerId: ctx.userId,
      reviewedAt: store.now(),
    },
  });
  await audit.write(store, ctx, { action: `comment.${decision}`, targetType: 'comment', targetId: id, detail: { targetId: comment.targetId } });
  return { ok: true, status: decision === 'approve' ? 'approved' : 'rejected' };
}

/** 批量操作：一次处理多条资源（审核/下架），任一条失败不影响其余（运营效率） */
async function adminContentBatch(store, ctx, payload) {
  const op = v.oneOf(payload.op, 'op', ['review', 'offline']);
  const ids = v.array(payload.ids, 'ids', { max: 50 }).map((x) => v.str(x, 'ids[]', { max: 64 }));
  const reason = v.str(payload.reason, 'reason', { required: false, max: 200 }) || null;
  const decision = op === 'review' ? v.oneOf(payload.decision, 'decision', ['approve', 'reject']) : null;
  if (op === 'review') requirePermission(ctx, PERMISSIONS.RESOURCE_REVIEW);
  else requirePermission(ctx, PERMISSIONS.RESOURCE_OFFLINE);

  const failed = [];
  let success = 0;
  for (const id of ids) {
    try {
      const doc = await store.get(COLLECTIONS.COURSE, id);
      if (!doc) throw fail('NOT_FOUND');
      requireSameSchool(ctx, doc.schoolId);
      if (op === 'review') {
        if (doc.status !== RESOURCE_STATUS.PENDING) throw fail('RESOURCE_STATE_INVALID');
        if (decision === 'reject' && !reason) throw fail('BAD_REQUEST', '批量驳回必须填写原因');
        await store.collection(COLLECTIONS.COURSE).doc(id).update({
          data: {
            status: decision === 'approve' ? RESOURCE_STATUS.PUBLISHED : RESOURCE_STATUS.REJECTED,
            rejectReason: decision === 'reject' ? reason : null,
            reviewerId: ctx.userId,
            reviewedAt: store.now(),
            updatedAt: store.now(),
          },
        });
      } else {
        await store.collection(COLLECTIONS.COURSE).doc(id).update({
          data: { status: RESOURCE_STATUS.OFFLINE, offlineReason: reason, offlineAt: store.now(), updatedAt: store.now() },
        });
      }
      success += 1;
    } catch (e) {
      failed.push({ id, code: e.code || 'INTERNAL_ERROR', message: e.message });
    }
  }
  await audit.write(store, ctx, { action: `content.batch.${op}`, targetType: 'course', targetId: null, detail: { count: ids.length, success, failed: failed.length, decision } });
  return { success, failed: failed.slice(0, 20), total: ids.length };
}

/** 把云存储 fileID 换成临时下载地址（Flutter/H5 不能直接用 cloud:// 协议，小程序端仍用 fileID） */
async function assetUrl(store, ctx, payload) {
  const fileID = v.str(payload.fileID, 'fileID', { max: 512 });
  if (!fileID.startsWith('cloud://')) return { url: fileID, temp: false };
  const res = await shared.cloud.sdk().getTempFileURL({ fileList: [fileID] });
  const item = ((res && res.fileList) || [])[0] || {};
  if (!item.tempFileURL) throw fail('NOT_FOUND', '文件不存在或已被清理');
  return { url: item.tempFileURL, temp: true };
}

const ACTIONS = {
  'content.list': contentList,
  'content.detail': contentDetail,
  'content.asset.url': assetUrl,
  'content.my': contentMy,
  'content.create': contentCreate,
  'content.update': contentUpdate,
  'content.submit': contentSubmit,
  'content.review': contentReview,
  'content.offline': contentOffline,
  'comment.create': commentCreate,
  'comment.list': commentList,
  'comment.report': commentReport,
  'admin.comment.list': adminCommentList,
  'admin.comment.review': adminCommentReview,
  'admin.content.batch': adminContentBatch,
  'favorite.toggle': favoriteToggle,
  'favorite.list': favoriteList,
  'learning.report': learningReport,
};

module.exports = { ACTIONS };
