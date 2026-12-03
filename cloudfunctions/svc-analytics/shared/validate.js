/** 参数校验：轻量、零依赖，返回清洗后的值或抛 VALIDATION_FAILED。 */

const { fail } = require('./errors');

function bad(field, message) {
  return fail('VALIDATION_FAILED', `${field}：${message}`, { field, message });
}

function str(value, field, opts = {}) {
  const { required = true, min = 1, max = 255, trim = true } = opts;
  if (value === undefined || value === null || value === '') {
    if (required) throw bad(field, '不能为空');
    return undefined;
  }
  if (typeof value !== 'string') throw bad(field, '必须是字符串');
  const v = trim ? value.trim() : value;
  if (v.length < min) throw bad(field, `长度不能少于 ${min}`);
  if (v.length > max) throw bad(field, `长度不能超过 ${max}`);
  return v;
}

function oneOf(value, field, allowed, opts = {}) {
  if (value === undefined && !opts.required) return undefined;
  if (!allowed.includes(value)) throw bad(field, `只能是 ${allowed.join(' / ')}`);
  return value;
}

function int(value, field, opts = {}) {
  const { min = 0, max = Number.MAX_SAFE_INTEGER, required = true } = opts;
  if (value === undefined || value === null || value === '') {
    if (required) throw bad(field, '不能为空');
    return undefined;
  }
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) throw bad(field, `必须是 ${min}-${max} 的整数`);
  return n;
}

function phone(value, field = 'phone') {
  const v = str(value, field, { max: 32 });
  if (!/^1[3-9]\d{9}$/.test(v)) throw bad(field, '手机号格式不正确');
  return v;
}

function array(value, field, opts = {}) {
  const { max = 20 } = opts;
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw bad(field, '必须是数组');
  if (value.length > max) throw bad(field, `最多 ${max} 项`);
  return value;
}

/** 口令强度：8-32 位，且同时含字母与数字（多端登录用） */
function password(value, field = 'password') {
  const v = str(value, field, { max: 32 });
  if (v.length < 8) throw bad(field, '至少 8 位');
  if (!/[A-Za-z]/.test(v) || !/\d/.test(v)) throw bad(field, '需同时包含字母和数字');
  return v;
}

module.exports = { array, int, oneOf, password, phone, str };
