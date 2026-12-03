/**
 * 云函数间内部调用签名：网关 → 域微服务，防伪造（外部无法直接调用域函数拿数据）。
 * 签名 = HMAC-SHA256(secret, `${ts}.${JSON.stringify(body)}`)
 */

const crypto = require('crypto');

const MAX_SKEW_SEC = 300;

function sign(body, secret) {
  const ts = Math.floor(Date.now() / 1000);
  const digest = crypto
    .createHmac('sha256', secret)
    .update(`${ts}.${JSON.stringify(body)}`)
    .digest('hex');
  return { ts, signature: digest };
}

function verify(body, ts, signature, secret) {
  if (!ts || !signature) return false;
  if (Math.abs(Math.floor(Date.now() / 1000) - Number(ts)) > MAX_SKEW_SEC) return false;
  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${ts}.${JSON.stringify(body)}`)
    .digest('hex');
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

module.exports = { sign, verify };
