/**
 * API 网关云函数（四层架构中的"接入与分发层"）。
 * 职责：身份解析 → 角色权限 → 限流 → 幂等 → 签名转发到域微服务 → 统一返回体。
 * 不承载业务逻辑，保证网关轻、可独立扩容。
 */

const cloud = require('wx-server-sdk');
const shared = require('./shared');
const { lookup } = require('./routes');

const { COLLECTIONS, ROLES, USER_STATUS } = shared.constants;
const { AppError, fail, normalize } = shared.errors;
const { ok, fail: failBody } = shared.response;
const { verify } = shared.jwt;
const { hasPermission } = shared.rbac;
const { check: rateCheck } = shared.ratelimit;
const internal = shared.internal;

const JWT_SECRET = process.env.JWT_SECRET || '';
const INTERNAL_SECRET = process.env.INTERNAL_SECRET || '';
const DEFAULT_RATE = { limit: 120, windowSec: 60 };

/** 允许"账号未激活/未绑定角色"仍然调用的动作白名单 */
const PRE_ACTIVE_ACTIONS = new Set(['user.me', 'user.profile.update', 'user.bindPhone', 'volunteer.apply', 'volunteer.me', 'school.list']);

function requestId() {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * 身份解析：小程序内优先用 wx.cloud 的 OPENID（免登录，保留原项目体验）；
 * H5/Flutter/微服务侧带 Bearer JWT（分布式认证）。
 */
async function resolveContext(store, event, wxContext) {
  const openid = wxContext.OPENID || null;
  let tokenPayload = null;

  if (event.token) {
    const result = verify(event.token, JWT_SECRET);
    if (!result.valid) throw fail(result.reason || 'TOKEN_INVALID');
    tokenPayload = result.payload;
  }

  const uid = tokenPayload ? tokenPayload.uid : openid;
  if (!uid) throw fail('UNAUTHENTICATED');

  const user = await store.get(COLLECTIONS.USER, uid);
  const roles = (tokenPayload && tokenPayload.roles) || (user && user.roles) || [];
  const schoolId = (user && user.schoolId) || (tokenPayload && tokenPayload.schoolId) || null;

  return {
    openid,
    userId: uid,
    tokenPayload,
    user,
    roles,
    schoolId,
    status: (user && user.status) || 'unknown',
    nickname: (user && user.nickname) || '',
    isNew: !user,
    ip: wxContext.CLIENTIP || null,
    userAgent: wxContext.CLIENTUA || null,
    requestId: requestId(),
  };
}

function assertRoutePermission(ctx, route) {
  if (route.perm === 'INTERNAL_ONLY') throw fail('FORBIDDEN');
  if (route.perm && !hasPermission(ctx.roles, route.perm)) throw fail('FORBIDDEN');
  if (route.perm === null) return; // OPEN：仅要求已识别身份

  if (ctx.roles.length === 0) throw fail('ROLE_NOT_BOUND');
  if (ctx.status === USER_STATUS.PENDING) throw fail('ACCOUNT_PENDING');
  if (ctx.status === USER_STATUS.DISABLED) throw fail('ACCOUNT_DISABLED');
}

async function withIdempotency(store, ctx, event, runner) {
  const key = event.payload && event.payload.idempotencyKey;
  if (!key || !event.route.write) return runner();
  const docId = `${ctx.userId}:${String(key).slice(0, 64)}`;
  const cached = await store.get(COLLECTIONS.IDEMPOTENCY, docId);
  if (cached && cached.response) return cached.response;
  const result = await runner();
  await store
    .collection(COLLECTIONS.IDEMPOTENCY)
    .add({ data: { _id: docId, action: event.action, response: result, createdAt: store.now(), expireAt: Date.now() + 86400000 } })
    .catch(() => null);
  return result;
}

async function main(event) {
  const store = shared.cloud.store();
  const wxContext = cloud.getWXContext();
  const action = event && event.action;
  const payload = (event && event.payload) || {};

  if (!action) return failBody('BAD_REQUEST', '缺少 action', undefined, null);

  const route = lookup(action);
  if (!route) return failBody('NOT_FOUND', `未知动作 ${action}`, undefined, null);

  // 内部回调（如 WebRTC 微服务录制完成）：不走用户身份，只认服务间签名
  if (route.perm === 'INTERNAL_ONLY') {
    const innerBody = { action, payload };
    if (!internal.verify(innerBody, event.ts, event.signature, INTERNAL_SECRET)) {
      return failBody('INTERNAL_SIGNATURE_INVALID', '内部调用签名无效', undefined, null);
    }
    const svcCtx = { userId: event.ctx && event.ctx.userId ? event.ctx.userId : 'svc-internal', openid: null, roles: [ROLES.PLATFORM_ADMIN], schoolId: null, nickname: '内部服务', status: 'active', requestId: requestId() };
    try {
      const body = { action, ctx: svcCtx, payload };
      const signed = internal.sign(body, INTERNAL_SECRET);
      const res = await cloud.callFunction({ name: route.svc, data: { ...body, ts: signed.ts, signature: signed.signature } });
      const result = (res && res.result) || {};
      if (result.code !== 0) throw new AppError(result.code, result.message, result.details);
      return ok(result.data, svcCtx.requestId);
    } catch (err) {
      const e = normalize(err);
      return failBody(e.code, e.message, e.details, null);
    }
  }

  let ctx;
  try {
    // 公开动作（登录）：没有身份也要能调，按 IP 维度限流
    if (route.public) {
      ctx = {
        openid: null,
        userId: `anon:${wxContext.CLIENTIP || 'unknown'}`,
        roles: [],
        schoolId: null,
        status: 'active',
        nickname: '',
        ip: wxContext.CLIENTIP || null,
        userAgent: wxContext.CLIENTUA || null,
        requestId: requestId(),
      };
      await rateCheck(store, ctx, action, route.rate || { limit: 10, windowSec: 300 });
      const pubBody = { action, ctx: { ...ctx }, payload };
      const pubSigned = internal.sign(pubBody, INTERNAL_SECRET);
      const pubRes = await cloud.callFunction({ name: route.svc, data: { ...pubBody, ts: pubSigned.ts, signature: pubSigned.signature } });
      const pubResult = (pubRes && pubRes.result) || {};
      if (pubResult.code !== 0) throw new AppError(pubResult.code, pubResult.message, pubResult.details);
      return ok(pubResult.data, ctx.requestId);
    }
    ctx = await resolveContext(store, event, wxContext);
    if (!PRE_ACTIVE_ACTIONS.has(action)) assertRoutePermission(ctx, route);
    else if (route.perm === 'INTERNAL_ONLY') throw fail('FORBIDDEN');

    await rateCheck(store, ctx, action, route.rate || DEFAULT_RATE);
  } catch (err) {
    const e = normalize(err);
    return failBody(e.code, e.message, e.details, null);
  }

  const invoke = async () => {
    const body = { action, ctx: { ...ctx, user: undefined }, payload };
    const signed = internal.sign(body, INTERNAL_SECRET);
    const res = await cloud.callFunction({
      name: route.svc,
      data: { ...body, ts: signed.ts, signature: signed.signature },
    });
    const result = (res && res.result) || {};
    if (result.code !== 0) throw new AppError(result.code, result.message, result.details);
    return result.data;
  };

  try {
    const data = await withIdempotency(store, ctx, { action, payload, route }, invoke);
    return ok(data, ctx.requestId);
  } catch (err) {
    const e = normalize(err);
    if (e.code === 'INTERNAL_ERROR') console.error('[gateway] action failed', action, err);
    return failBody(e.code, e.message, e.details, ctx.requestId);
  }
}

exports.main = async (event) => main(event);
exports.__test = { assertRoutePermission, resolveContext };
