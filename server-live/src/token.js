/**
 * 房间令牌校验：与云函数 svc-live 使用同一 SFU_SECRET（HS256）。
 * 令牌载荷：{ roomId, uid, role: anchor|viewer|monitor, kind: 'sfu', exp }
 */

const crypto = require('crypto');
const { config } = require('./config');

function b64url(buf) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlDecode(str) {
  const p = str.replace(/-/g, '+').replace(/_/g, '/');
  return Buffer.from(p + '='.repeat((4 - (p.length % 4)) % 4), 'base64');
}

function verifyToken(token) {
  if (!token || typeof token !== 'string') return { valid: false, reason: 'TOKEN_INVALID' };
  const parts = token.split('.');
  if (parts.length !== 3) return { valid: false, reason: 'TOKEN_INVALID' };
  const [h, p, s] = parts;
  const expected = b64url(crypto.createHmac('sha256', config.sfuSecret).update(`${h}.${p}`).digest());
  const a = Buffer.from(s);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return { valid: false, reason: 'TOKEN_INVALID' };

  let payload;
  try {
    payload = JSON.parse(b64urlDecode(p).toString('utf8'));
  } catch (e) {
    return { valid: false, reason: 'TOKEN_INVALID' };
  }
  if (payload.kind !== 'sfu') return { valid: false, reason: 'TOKEN_INVALID' };
  if (typeof payload.exp === 'number' && payload.exp < Math.floor(Date.now() / 1000)) {
    return { valid: false, reason: 'TOKEN_EXPIRED' };
  }
  return { valid: true, payload };
}

/** 招募/回放场景：签署内部回调签名（与云函数 shared/internal.js 一致） */
function signInternal(body) {
  const ts = Math.floor(Date.now() / 1000);
  const signature = crypto.createHmac('sha256', config.internalSecret).update(`${ts}.${JSON.stringify(body)}`).digest('hex');
  return { ts, signature };
}

module.exports = { signInternal, verifyToken };
