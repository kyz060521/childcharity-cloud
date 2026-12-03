/**
 * 域微服务统一入口工厂：校验内部签名 → 动作分发 → 统一返回体。
 * 防止外部直接 callFunction 域名函数绕过网关（越权拿数据）。
 */

const shared = require('./index');

function createEntry(functionName, actions) {
  const INTERNAL_SECRET = process.env.INTERNAL_SECRET || '';

  async function main(event) {
    const { action, ctx, payload, ts, signature } = event || {};
    const body = { action, ctx, payload };
    if (!shared.internal.verify(body, ts, signature, INTERNAL_SECRET)) {
      return { code: 'INTERNAL_SIGNATURE_INVALID', message: shared.errors.ERROR_MESSAGES.INTERNAL_SIGNATURE_INVALID };
    }
    if (!ctx || !ctx.userId) return { code: 'UNAUTHENTICATED', message: shared.errors.ERROR_MESSAGES.UNAUTHENTICATED };

    const handler = actions[action];
    if (!handler) return { code: 'NOT_FOUND', message: `未知动作 ${action}` };

    try {
      const data = await handler(shared.cloud.store(), ctx, payload || {});
      return { code: 0, data };
    } catch (err) {
      const e = shared.errors.normalize(err);
      if (e.code === 'INTERNAL_ERROR') {
        console.error(`[${functionName}] action failed`, action, err);
      }
      return { code: e.code, message: e.message, details: e.details };
    }
  }

  return { main };
}

module.exports = { createEntry };
