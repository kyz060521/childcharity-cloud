/**
 * 统一错误模型：code 为稳定大写枚举，前端按 code 分支，不解析 message。
 * 返回体固定 { code, message, data, requestId }，code === 0 表示成功。
 */

const ERROR_MESSAGES = {
  BAD_REQUEST: '请求参数不合法',
  UNAUTHENTICATED: '未登录或登录已失效',
  TOKEN_INVALID: '登录凭证无效',
  TOKEN_EXPIRED: '登录已过期，请重新登录',
  FORBIDDEN: '没有权限执行此操作',
  ROLE_NOT_BOUND: '账号尚未绑定角色，请联系学校或平台管理员',
  ACCOUNT_PENDING: '账号正在审核中，请等待学院管理员通过',
  ACCOUNT_DISABLED: '账号已被停用',
  NOT_FOUND: '数据不存在',
  CONFLICT: '数据冲突',
  PHONE_EXISTS: '手机号已存在',
  WEAK_PASSWORD: '密码强度不足',
  RATE_LIMITED: '操作过于频繁，请稍后再试',
  VALIDATION_FAILED: '请求参数不合法',
  CROSS_SCHOOL_FORBIDDEN: '不能操作其他学校的资源',
  RESOURCE_STATE_INVALID: '资源当前状态不允许该操作',
  LIVE_STATE_INVALID: '直播当前状态不允许该操作',
  VOLUNTEER_NOT_APPROVED: '志愿者尚未通过审核，不能开播',
  INTERNAL_ERROR: '服务器内部错误',
  INTERNAL_SIGNATURE_INVALID: '内部调用签名无效',
};

class AppError extends Error {
  constructor(code, message, details, httpStatus) {
    super(message || ERROR_MESSAGES[code] || code);
    this.name = 'AppError';
    this.code = code;
    this.details = details;
    this.httpStatus = httpStatus;
  }
}

function fail(code, message, details) {
  return new AppError(code, message, details);
}

function isAppError(err) {
  return err instanceof AppError || (err && err.name === 'AppError' && typeof err.code === 'string');
}

/** 把任意异常收敛成可返回的 AppError，避免把云数据库报错原文泄露给前端 */
function normalize(err) {
  if (isAppError(err)) return err;
  const message = err && err.message ? String(err.message) : '';
  if (message.includes('duplicate key')) return fail('CONFLICT', '数据已存在');
  return fail('INTERNAL_ERROR');
}

module.exports = { AppError, ERROR_MESSAGES, fail, isAppError, normalize };
