/**
 * JWT（HS256）签发与校验，纯 Node crypto 实现，零外部依赖，云函数冷启动更轻。
 * 基于 JWT 的分布式认证 —— 云函数、WebRTC 微服务（server-live）共用同一密钥校验。
 */

const crypto = require('crypto');

function base64url(buf) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64urlDecode(str) {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/');
  return Buffer.from(padded + '='.repeat((4 - (padded.length % 4)) % 4), 'base64');
}

function sign(payload, secret, options = {}) {
  if (!secret) throw new Error('JWT secret required');
  const header = { alg: 'HS256', typ: 'JWT' };
  const now = Math.floor(Date.now() / 1000);
  const body = Object.assign({ iat: now, exp: now + (options.expiresIn || 7200) }, payload);
  const seg = [base64url(JSON.stringify(header)), base64url(JSON.stringify(body))].join('.');
  const sig = base64url(crypto.createHmac('sha256', secret).update(seg).digest());
  return `${seg}.${sig}`;
}

function verify(token, secret) {
  if (!token || typeof token !== 'string') return { valid: false, reason: 'TOKEN_INVALID' };
  const parts = token.split('.');
  if (parts.length !== 3) return { valid: false, reason: 'TOKEN_INVALID' };
  const [h, p, s] = parts;
  const expected = base64url(crypto.createHmac('sha256', secret).update(`${h}.${p}`).digest());
  const a = Buffer.from(s);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { valid: false, reason: 'TOKEN_INVALID' };
  }
  let payload;
  try {
    payload = JSON.parse(base64urlDecode(p).toString('utf8'));
  } catch (e) {
    return { valid: false, reason: 'TOKEN_INVALID' };
  }
  if (typeof payload.exp === 'number' && payload.exp < Math.floor(Date.now() / 1000)) {
    return { valid: false, reason: 'TOKEN_EXPIRED' };
  }
  return { valid: true, payload };
}

module.exports = { sign, verify };
