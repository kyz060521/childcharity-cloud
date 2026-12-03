/** 统一返回体：{ code: 0, message: 'ok', data, requestId }。小程序端只判断 code。 */

function ok(data, requestId) {
  return { code: 0, message: 'ok', data: data === undefined ? null : data, requestId: requestId || null };
}

function fail(code, message, details, requestId) {
  const body = { code, message, requestId: requestId || null };
  if (details !== undefined && details !== null) body.details = details;
  return body;
}

module.exports = { fail, ok };
