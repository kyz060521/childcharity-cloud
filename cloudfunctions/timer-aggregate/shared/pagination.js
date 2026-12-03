/** 分页：page 从 1 开始，pageSize 上限 100，防止前端一次拉全表。 */

const { fail } = require('./errors');

function normalize(query = {}) {
  const page = Number(query.page || 1);
  const pageSize = Number(query.pageSize || 20);
  if (!Number.isInteger(page) || page < 1) throw fail('VALIDATION_FAILED', '分页参数不合法', { field: 'page' });
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) {
    throw fail('VALIDATION_FAILED', 'pageSize 只能是 1-100', { field: 'pageSize' });
  }
  return { page, pageSize, skip: (page - 1) * pageSize, limit: pageSize };
}

function build(items, total, { page, pageSize }) {
  return { items, total, page, pageSize, pages: pageSize ? Math.ceil(total / pageSize) : 0 };
}

module.exports = { build, normalize };
