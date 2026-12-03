/**
 * svc-live：实时教学微服务（实时教学模块）
 * 志愿者开播 → 儿童加入 → 文字互动 → 结束录制 → 学院管理员审核回放上线。
 * 媒体面由 server-live（云原生容器微服务：WebRTC SFU）承载，本函数只做控制面与令牌签发。
 */

const shared = require('./shared');
const { COLLECTIONS, CONTENT_TYPES, LIVE_STATUS, PERMISSIONS, ROLES } = shared.constants;
const { fail } = shared.errors;
const v = shared.validate;
const { build, normalize } = shared.pagination;
const { requirePermission, requireSameSchool, isApprovedVolunteer, hasPermission } = shared.rbac;
const audit = shared.audit;

const SFU_SECRET = process.env.SFU_SECRET || '';
const SFU_URL = process.env.SFU_URL || '';
const STUN_URLS = (process.env.STUN_URLS || 'stun:stun.l.google.com:19302').split(',').filter(Boolean);
const TURN_URL = process.env.TURN_URL || '';
const TURN_USER = process.env.TURN_USER || '';
const TURN_PASS = process.env.TURN_PASS || '';

function roomToken(roomId, uid, role, extra = {}) {
  return shared.jwt.sign({ roomId, uid, role, kind: 'sfu', ...extra }, SFU_SECRET, { expiresIn: extra.seconds || 7200 });
}

function rtcConfig() {
  const iceServers = [{ urls: STUN_URLS }];
  if (TURN_URL) iceServers.push({ urls: TURN_URL, username: TURN_USER, credential: TURN_PASS });
  return {
    iceServers,
    // 弱网优化：FEC / 丢包补偿参数下发，客户端按此设置 SDP/maxBitrate
    degrade: { enabled: true, maxBitrateKbps: 800, fecPreferred: true, jitterBufferMs: 200 },
  };
}

async function liveCreate(store, ctx, payload) {
  requirePermission(ctx, PERMISSIONS.LIVE_START);
  const user = await store.get(COLLECTIONS.USER, ctx.userId);
  if (!isApprovedVolunteer(user)) throw fail('VOLUNTEER_NOT_APPROVED');
  const title = v.str(payload.title, 'title', { max: 60 });
  const courseId = payload.courseId ? v.str(payload.courseId, 'courseId', { max: 64 }) : null;
  const plannedAt = payload.plannedAt ? v.str(payload.plannedAt, 'plannedAt', { max: 40 }) : null;

  const roomId = `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const doc = {
    roomId,
    title,
    courseId,
    anchorId: ctx.userId,
    anchorName: ctx.nickname || '',
    schoolId: ctx.schoolId || user.schoolId || null,
    status: LIVE_STATUS.SCHEDULED,
    plannedAt,
    startedAt: null,
    endedAt: null,
    peakViewers: 0,
    viewerCount: 0,
    recordingFileID: null,
    replayStatus: null,
    favoriteCount: 0,
    createdAt: store.now(),
    updatedAt: store.now(),
  };
  const res = await store.collection(COLLECTIONS.LIVE).add({ data: doc });
  await audit.write(store, ctx, { action: 'live.create', targetType: 'live', targetId: res._id, detail: { roomId } });
  return { id: res._id, roomId, sfuUrl: SFU_URL, publishToken: roomToken(roomId, ctx.userId, 'anchor') };
}

async function liveStart(store, ctx, payload) {
  requirePermission(ctx, PERMISSIONS.LIVE_START);
  const id = v.str(payload.id, 'id', { max: 64 });
  const doc = await store.get(COLLECTIONS.LIVE, id);
  if (!doc) throw fail('NOT_FOUND');
  if (doc.anchorId !== ctx.userId) throw fail('FORBIDDEN', '只能操作自己的直播');
  if (![LIVE_STATUS.SCHEDULED, LIVE_STATUS.ENDED].includes(doc.status)) throw fail('LIVE_STATE_INVALID');
  await store.collection(COLLECTIONS.LIVE).doc(id).update({
    data: { status: LIVE_STATUS.LIVING, startedAt: store.now(), endedAt: null, updatedAt: store.now() },
  });
  await audit.write(store, ctx, { action: 'live.start', targetType: 'live', targetId: id, detail: { roomId: doc.roomId } });
  return {
    id,
    roomId: doc.roomId,
    sfuUrl: SFU_URL,
    publishToken: roomToken(doc.roomId, ctx.userId, 'anchor'),
    rtcConfig: rtcConfig(),
  };
}

async function liveJoin(store, ctx, payload) {
  const id = v.str(payload.id, 'id', { max: 64 });
  const doc = await store.get(COLLECTIONS.LIVE, id);
  if (!doc) throw fail('NOT_FOUND');

  const isAdmin = ctx.roles.includes(ROLES.SCHOOL_ADMIN) || ctx.roles.includes(ROLES.PLATFORM_ADMIN);
  const canJoinLive = doc.status === LIVE_STATUS.LIVING;
  // 儿童只能看已审核上线的回放；未审核录制（replay_pending）不可点播（合规红线）
  const canWatchReplay = doc.status === LIVE_STATUS.REPLAY_ONLINE;
  if (!isAdmin && !canJoinLive && !canWatchReplay) throw fail('LIVE_STATE_INVALID', '直播未开始或回放未上线');

  await store.collection(COLLECTIONS.LIVE).doc(id).update({ data: { viewerCount: store.command.inc(1) } }).catch(() => null);
  const role = isAdmin ? 'monitor' : 'viewer';
  return {
    id,
    roomId: doc.roomId,
    status: doc.status,
    sfuUrl: SFU_URL,
    subscribeToken: roomToken(doc.roomId, ctx.userId, role, { seconds: 4 * 3600 }),
    rtcConfig: rtcConfig(),
    anchorId: doc.anchorId,
    recordingFileID: canWatchReplay ? doc.recordingFileID : null,
  };
}

async function liveEnd(store, ctx, payload) {
  requirePermission(ctx, PERMISSIONS.LIVE_START);
  const id = v.str(payload.id, 'id', { max: 64 });
  const doc = await store.get(COLLECTIONS.LIVE, id);
  if (!doc) throw fail('NOT_FOUND');
  if (doc.anchorId !== ctx.userId) throw fail('FORBIDDEN', '只能结束自己的直播');
  if (doc.status !== LIVE_STATUS.LIVING) throw fail('LIVE_STATE_INVALID');
  const peak = Math.max(doc.peakViewers || 0, doc.viewerCount || 0);
  await store.collection(COLLECTIONS.LIVE).doc(id).update({
    data: { status: LIVE_STATUS.ENDED, endedAt: store.now(), peakViewers: peak, updatedAt: store.now() },
  });
  await audit.write(store, ctx, { action: 'live.end', targetType: 'live', targetId: id, detail: { peakViewers: peak } });
  return { ok: true, peakViewers: peak };
}

async function liveList(store, ctx, payload) {
  const { skip, limit, page, pageSize } = normalize(payload);
  // 儿童/志愿者只看公开状态；学院管理员可按任意状态筛选（回放待审核需要它）
  const isReviewer = hasPermission(ctx.roles, PERMISSIONS.LIVE_REVIEW);
  const where = {};
  if (payload.status && isReviewer) {
    where.status = v.oneOf(payload.status, 'status', Object.values(LIVE_STATUS));
  } else {
    const PUBLIC_STATUSES = [LIVE_STATUS.SCHEDULED, LIVE_STATUS.LIVING, LIVE_STATUS.REPLAY_ONLINE];
    where.status = store.command.in ? store.command.in(PUBLIC_STATUSES) : LIVE_STATUS.LIVING;
  }
  if (ctx.schoolId) where.schoolId = ctx.schoolId;
  const [rows, total] = await Promise.all([
    store.list(COLLECTIONS.LIVE, where, { orderBy: 'startedAt', skip, limit }),
    store.count(COLLECTIONS.LIVE, where),
  ]);
  return build(rows.map(publicLive), total, { page, pageSize });
}

function publicLive(l) {
  return {
    id: l._id,
    roomId: l.roomId,
    title: l.title,
    anchorName: l.anchorName,
    status: l.status,
    startedAt: l.startedAt,
    peakViewers: l.peakViewers || 0,
    recordingFileID: l.status === LIVE_STATUS.REPLAY_ONLINE ? l.recordingFileID : null,
  };
}

async function liveDetail(store, ctx, payload) {
  const id = v.str(payload.id, 'id', { max: 64 });
  const doc = await store.get(COLLECTIONS.LIVE, id);
  if (!doc) throw fail('NOT_FOUND');
  return publicLive(doc);
}

async function messageSend(store, ctx, payload) {
  const id = v.str(payload.id, 'id', { max: 64 });
  const content = v.str(payload.content, 'content', { max: 200 });
  const live = await store.get(COLLECTIONS.LIVE, id);
  if (!live || live.status !== LIVE_STATUS.LIVING) throw fail('LIVE_STATE_INVALID');
  await store.collection(COLLECTIONS.LIVE_MESSAGE).add({
    data: { liveId: id, roomId: live.roomId, userId: ctx.userId, nickname: ctx.nickname || '', content, createdAt: store.now() },
  });
  return { ok: true };
}

async function messageList(store, ctx, payload) {
  const id = v.str(payload.id, 'id', { max: 64 });
  const after = payload.after ? v.int(payload.after, 'after', { min: 0 }) : 0;
  const rows = await store.collection(COLLECTIONS.LIVE_MESSAGE).where({ liveId: id, createdAt: store.command.gt(new Date(after)) }).orderBy('createdAt', 'asc').limit(50).get().catch(() => ({ data: [] }));
  return { items: rows.data.map((m) => ({ id: m._id, nickname: m.nickname, content: m.content, createdAt: m.createdAt })) };
}

/** 直播录制回调（由 server-live 通过 HTTP 触发器调用，必须带内部签名） */
async function recordingCallback(store, ctx, payload) {
  const roomId = v.str(payload.roomId, 'roomId', { max: 64 });
  const recordingFileID = v.str(payload.recordingFileID, 'recordingFileID', { max: 512 });
  const durationSec = v.int(payload.durationSec, 'durationSec', { required: false, min: 0, max: 36000 }) || 0;
  const doc = await store.collection(COLLECTIONS.LIVE).where({ roomId }).limit(1).get();
  if (!doc.data.length) throw fail('NOT_FOUND');
  const live = doc.data[0];
  await store.collection(COLLECTIONS.LIVE).doc(live._id).update({
    data: {
      recordingFileID,
      recordingDurationSec: durationSec,
      status: LIVE_STATUS.REPLAY_PENDING,
      replayStatus: 'pending',
      updatedAt: store.now(),
    },
  });
  return { ok: true, liveId: live._id };
}

/** 学院管理员审核回放：通过则上线"回放专区"（实时教学模块） */
async function replayReview(store, ctx, payload) {
  requirePermission(ctx, PERMISSIONS.LIVE_REVIEW);
  const id = v.str(payload.id, 'id', { max: 64 });
  const decision = v.oneOf(payload.decision, 'decision', ['approve', 'reject']);
  const reason = v.str(payload.reason, 'reason', { required: false, max: 200 });
  if (decision === 'reject' && !reason) throw fail('BAD_REQUEST', '驳回必须填写原因');
  const live = await store.get(COLLECTIONS.LIVE, id);
  if (!live) throw fail('NOT_FOUND');
  if (live.status !== LIVE_STATUS.REPLAY_PENDING) throw fail('LIVE_STATE_INVALID', '该直播不在待审核状态');
  requireSameSchool(ctx, live.schoolId);

  await store.collection(COLLECTIONS.LIVE).doc(id).update({
    data: {
      status: decision === 'approve' ? LIVE_STATUS.REPLAY_ONLINE : LIVE_STATUS.REPLAY_REJECTED,
      replayStatus: decision === 'approve' ? 'online' : 'rejected',
      replayReason: reason || null,
      replayReviewedBy: ctx.userId,
      replayReviewedAt: store.now(),
      updatedAt: store.now(),
    },
  });
  await audit.write(store, ctx, { action: `live.replay.${decision}`, targetType: 'live', targetId: id, detail: { reason } });
  return { ok: true, status: decision === 'approve' ? LIVE_STATUS.REPLAY_ONLINE : LIVE_STATUS.REPLAY_REJECTED };
}

const ACTIONS = {
  'live.create': liveCreate,
  'live.start': liveStart,
  'live.end': liveEnd,
  'live.join': liveJoin,
  'live.leave': async () => ({ ok: true }),
  'live.list': liveList,
  'live.detail': liveDetail,
  'live.message.send': messageSend,
  'live.message.list': messageList,
  'live.replay.review': replayReview,
  'live.recording.callback': recordingCallback,
};

module.exports = { ACTIONS, rtcConfig, roomToken };
