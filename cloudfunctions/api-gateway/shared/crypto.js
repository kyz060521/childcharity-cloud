/**
 * 口令哈希：scrypt + 随机盐，格式 `scrypt$N$r$p$salt$hash`（base64）。
 * 用于 Flutter / H5 多端账号密码登录；小程序端仍走微信身份免登录。
 */

const crypto = require('crypto');

const N = 16384;
const R = 8;
const P = 1;
const KEYLEN = 64;

function hashPassword(password, salt) {
  const s = salt || crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, s, KEYLEN, { N, r: R, p: P, maxmem: 64 * 1024 * 1024 });
  return `scrypt$${N}$${R}$${P}$${s.toString('base64')}$${hash.toString('base64')}`;
}

function verifyPassword(password, stored) {
  if (!stored || typeof stored !== 'string') return false;
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, n, r, p, saltB64, hashB64] = parts;
  const salt = Buffer.from(saltB64, 'base64');
  const expected = Buffer.from(hashB64, 'base64');
  let actual;
  try {
    actual = crypto.scryptSync(password, salt, expected.length, { N: Number(n), r: Number(r), p: Number(p), maxmem: 64 * 1024 * 1024 });
  } catch (e) {
    return false;
  }
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

/** 管理员建号时的一次性初始口令：去掉易混淆字符，8 位 */
function tempPassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  let out = '';
  while (out.length < 8) {
    const idx = crypto.randomInt(0, chars.length);
    out += chars[idx];
  }
  return out;
}

module.exports = { hashPassword, verifyPassword, tempPassword };
