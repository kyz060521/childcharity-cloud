const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('../shared/jwt');

const SECRET = 'test-secret';

test('JWT：签发后可校验，载荷保持一致', () => {
  const token = jwt.sign({ uid: 'openid_1', roles: ['child'], schoolId: 'S1' }, SECRET, { expiresIn: 600 });
  const result = jwt.verify(token, SECRET);
  assert.equal(result.valid, true);
  assert.equal(result.payload.uid, 'openid_1');
  assert.deepEqual(result.payload.roles, ['child']);
});

test('JWT：被篡改的载荷校验失败', () => {
  const token = jwt.sign({ uid: 'a' }, SECRET);
  const parts = token.split('.');
  const forged = Buffer.from(JSON.stringify({ uid: 'b', exp: 9999999999 })).toString('base64url');
  const tampered = `${parts[0]}.${forged}.${parts[2]}`;
  const result = jwt.verify(tampered, SECRET);
  assert.equal(result.valid, false);
  assert.equal(result.reason, 'TOKEN_INVALID');
});

test('JWT：使用不同密钥校验失败', () => {
  const token = jwt.sign({ uid: 'a' }, SECRET);
  assert.equal(jwt.verify(token, 'other-secret').valid, false);
});

test('JWT：过期令牌返回 TOKEN_EXPIRED', () => {
  const token = jwt.sign({ uid: 'a' }, SECRET, { expiresIn: -60 });
  const result = jwt.verify(token, SECRET);
  assert.equal(result.valid, false);
  assert.equal(result.reason, 'TOKEN_EXPIRED');
});
