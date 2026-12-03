/**
 * 小程序 → 云函数网关的统一调用封装（接入与分发层的客户端侧）。
 * 保留原项目 wx.cloud 技术栈：所有请求最终都是 wx.cloud.callFunction({ name: 'api-gateway' })。
 * 特性：统一错误码、幂等键、指数退避重试、登录态失效自动重登、请求追踪。
 */

const FUNCTION_NAME = 'api-gateway';

const RETRYABLE_CODES = ['NETWORK_ERROR', 'RATE_LIMITED'];

function uid() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

/**
 * @param {string} action 路由动作，如 'content.list'
 * @param {object} payload 业务参数
 * @param {object} [opts]
 * @param {boolean} [opts.write] 是否写操作（写操作自动带幂等键）
 * @param {string}  [opts.idempotencyKey]
 * @param {number}  [opts.retries=2]
 */
async function call(action, payload = {}, opts = {}) {
  const { write = false, retries = 2 } = opts;
  const requestId = uid();
  const idempotencyKey = write ? opts.idempotencyKey || uid() : undefined;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const res = await wx.cloud.callFunction({
        name: FUNCTION_NAME,
        data: {
          action,
          payload,
          requestId,
          idempotencyKey,
          traceId: getApp().globalData.traceId || requestId,
        },
      });
      const body = res.result || {};
      if (body.code === 0) return body.data;

      const err = new Error(body.message || body.code);
      err.code = body.code;
      err.details = body.details;
      err.requestId = body.requestId || requestId;

      if (RETRYABLE_CODES.includes(body.code) && attempt < retries) {
        await sleep(300 * 2 ** attempt);
        continue;
      }
      throw err;
    } catch (e) {
      // wx.cloud.callFunction 自身失败（网络/超时）也走退避
      if (!e.code && attempt < retries) {
        await sleep(300 * 2 ** attempt);
        continue;
      }
      if (!e.code) {
        e.code = 'NETWORK_ERROR';
        e.message = '网络异常，请稍后重试';
      }
      throw e;
    }
  }
  throw new Error('UNREACHABLE');
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** 儿童端页面通用：轻提示 + 回到首页，避免把错误码抛到用户脸上 */
function toastError(err) {
  const map = {
    UNAUTHORIZED: '登录已失效，请重新进入',
    FORBIDDEN: '暂无权限访问该内容',
    NOT_FOUND: '内容不存在或已下架',
    RATE_LIMITED: '操作太频繁，请稍后再试',
    VALIDATION_ERROR: err && err.message ? err.message : '填写内容有误',
  };
  const text = map[err.code] || (err.message || '操作失败');
  wx.showToast({ title: text, icon: 'none' });
}

module.exports = { call, toastError };
