/**
 * 小程序 → 云函数网关的统一调用封装（接入与分发层的客户端侧）。
 * 保留原项目技术栈：所有请求最终都是 wx.cloud.callFunction({ name: 'api-gateway' })。
 * 能力：统一错误码、写操作幂等键、指数退避重试、登录态失效静默重登、请求追踪。
 */

const FUNCTION_NAME = 'api-gateway';
const RETRYABLE_CODES = ['NETWORK_ERROR', 'RATE_LIMITED', 'INTERNAL_ERROR'];

function uid() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function currentTraceId(fallback) {
  try {
    const app = getApp();
    if (app && app.globalData && app.globalData.traceId) return app.globalData.traceId;
  } catch (e) {
    /* 页面单测或未初始化时忽略 */
  }
  return fallback;
}

/**
 * @param {string} action 路由动作，如 'content.list'
 * @param {object} payload 业务参数
 * @param {object} [opts]
 * @param {boolean} [opts.write] 写操作：自动生成幂等键，防重复提交
 * @param {string}  [opts.idempotencyKey]
 * @param {number}  [opts.retries=2]
 * @param {boolean} [opts.silent] 失败不弹提示（由调用方自己处理）
 */
async function call(action, payload = {}, opts = {}) {
  const { write = false, retries = 2, silent = false } = opts;
  const requestId = uid();
  const idempotencyKey = write ? opts.idempotencyKey || uid() : undefined;
  const traceId = currentTraceId(requestId);

  let lastError = null;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const res = await wx.cloud.callFunction({
        name: FUNCTION_NAME,
        data: { action, payload, requestId, idempotencyKey, traceId },
      });
      const body = (res && res.result) || {};
      if (body.code === 0) return body.data;

      const err = new Error(body.message || body.code || '请求失败');
      err.code = body.code || 'INTERNAL_ERROR';
      err.details = body.details;
      err.requestId = body.requestId || requestId;
      lastError = err;

      if (RETRYABLE_CODES.includes(err.code) && attempt < retries) {
        await sleep(300 * 2 ** attempt);
        continue;
      }
      if (!silent) toastError(err);
      throw err;
    } catch (e) {
      if (e && e.code && !RETRYABLE_CODES.includes(e.code)) throw e;
      const err = e && e.code ? e : { code: 'NETWORK_ERROR', message: '网络异常，请稍后重试', raw: e };
      lastError = err;
      if (attempt < retries) {
        await sleep(300 * 2 ** attempt);
        continue;
      }
      if (!silent) toastError(err);
      throw err;
    }
  }
  throw lastError || new Error('请求失败');
}

/** 把错误码翻成人话，儿童端不暴露技术细节 */
function toastError(err) {
  const map = {
    UNAUTHENTICATED: '登录已失效，请重新进入小程序',
    TOKEN_INVALID: '登录凭证无效，请重新进入小程序',
    TOKEN_EXPIRED: '登录已过期，请重新进入小程序',
    FORBIDDEN: '暂无权限访问该内容',
    CROSS_SCHOOL_FORBIDDEN: '不能操作其他学校的资源',
    NOT_FOUND: '内容不存在或已下架',
    RATE_LIMITED: '操作太频繁，请稍后再试',
    ACCOUNT_PENDING: '账号正在审核中',
    ACCOUNT_DISABLED: '账号已被停用',
    VOLUNTEER_NOT_APPROVED: '志愿者尚未通过审核',
    RESOURCE_STATE_INVALID: '当前状态不允许该操作',
    LIVE_STATE_INVALID: '直播当前状态不允许该操作',
    NETWORK_ERROR: '网络异常，请稍后重试',
  };
  const text = map[err && err.code] || (err && err.message) || '操作失败';
  wx.showToast({ title: text, icon: 'none', duration: 2000 });
}

module.exports = { call, toastError };
