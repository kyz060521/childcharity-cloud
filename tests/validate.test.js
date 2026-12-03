const test = require('node:test');
const assert = require('node:assert/strict');
const v = require('../shared/validate');
const { normalize, build } = require('../shared/pagination');

test('手机号校验', () => {
  assert.equal(v.phone('13800000000'), '13800000000');
  assert.throws(() => v.phone('12345'), /手机号格式不正确/);
});

test('字符串长度与必填', () => {
  assert.equal(v.str('  标题  ', 'title', { max: 20 }), '标题');
  assert.throws(() => v.str('', 'title'), /不能为空/);
  assert.throws(() => v.str('a'.repeat(21), 'title', { max: 20 }), /不能超过 20/);
});

test('枚举校验', () => {
  assert.equal(v.oneOf('approve', 'decision', ['approve', 'reject']), 'approve');
  assert.throws(() => v.oneOf('pass', 'decision', ['approve', 'reject']), /只能是/);
});

test('分页上限 100，防止拉全表', () => {
  assert.deepEqual(normalize({ page: '2', pageSize: '10' }), { page: 2, pageSize: 10, skip: 10, limit: 10 });
  assert.throws(() => normalize({ page: 1, pageSize: 500 }), /pageSize/);
  assert.equal(build([1, 2], 25, { page: 2, pageSize: 10 }).pages, 3);
});
