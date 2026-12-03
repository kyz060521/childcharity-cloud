/**
 * 路由表 = "API 网关"层：动作 → 域微服务 / 权限点 / 限流策略。
 * 网关只做鉴权、限流、幂等与转发，业务逻辑全部在域函数内。
 */

const { PERMISSIONS } = require('./shared/constants');

const OPEN = null; // 无需角色权限，仅需身份

const ROUTES = {
  // ── 用户管理模块
  'user.me': { svc: 'svc-user', perm: OPEN },
  'user.profile.update': { svc: 'svc-user', perm: OPEN, write: true },
  'user.bindPhone': { svc: 'svc-user', perm: OPEN, write: true, rate: { limit: 10, windowSec: 60 } },
  // 多端登录：无身份态入口，只允许手机号+口令换 JWT（网关按 IP 限流防撞库）
  'auth.login': { svc: 'svc-user', perm: OPEN, write: true, public: true, rate: { limit: 10, windowSec: 300 } },
  'user.password.set': { svc: 'svc-user', perm: OPEN, write: true, rate: { limit: 5, windowSec: 300 } },
  'school.list': { svc: 'svc-user', perm: OPEN },
  'child.list': { svc: 'svc-user', perm: OPEN },
  'child.detail': { svc: 'svc-user', perm: OPEN },
  'child.create': { svc: 'svc-user', perm: PERMISSIONS.CHILD_MANAGE, write: true },
  'child.update': { svc: 'svc-user', perm: PERMISSIONS.CHILD_MANAGE, write: true },
  'child.import': { svc: 'svc-user', perm: PERMISSIONS.CHILD_MANAGE, write: true, rate: { limit: 5, windowSec: 60 } },
  'volunteer.apply': { svc: 'svc-user', perm: OPEN, write: true, rate: { limit: 5, windowSec: 3600 } },
  'volunteer.me': { svc: 'svc-user', perm: OPEN },
  'admin.volunteer.list': { svc: 'svc-user', perm: PERMISSIONS.USER_REVIEW },
  'admin.volunteer.review': { svc: 'svc-user', perm: PERMISSIONS.USER_REVIEW, write: true },
  'admin.account.create': { svc: 'svc-user', perm: PERMISSIONS.ACCOUNT_CREATE, write: true },
  'admin.user.list': { svc: 'svc-admin', perm: PERMISSIONS.ACCOUNT_CREATE },

  // ── 资源管理模块
  'content.list': { svc: 'svc-content', perm: PERMISSIONS.RESOURCE_READ },
  'content.detail': { svc: 'svc-content', perm: PERMISSIONS.RESOURCE_READ },
  'content.asset.url': { svc: 'svc-content', perm: PERMISSIONS.RESOURCE_READ, rate: { limit: 60, windowSec: 60 } },
  'content.my': { svc: 'svc-content', perm: PERMISSIONS.RESOURCE_READ },
  'content.create': { svc: 'svc-content', perm: PERMISSIONS.RESOURCE_WRITE, write: true, rate: { limit: 20, windowSec: 3600 } },
  'content.update': { svc: 'svc-content', perm: PERMISSIONS.RESOURCE_WRITE, write: true },
  'content.submit': { svc: 'svc-content', perm: PERMISSIONS.RESOURCE_SUBMIT, write: true },
  'content.review': { svc: 'svc-content', perm: PERMISSIONS.RESOURCE_REVIEW, write: true },
  'content.offline': { svc: 'svc-content', perm: PERMISSIONS.RESOURCE_OFFLINE, write: true },
  'comment.create': { svc: 'svc-content', perm: PERMISSIONS.RESOURCE_READ, write: true, rate: { limit: 20, windowSec: 60 } },
  'comment.list': { svc: 'svc-content', perm: PERMISSIONS.RESOURCE_READ },
  'comment.report': { svc: 'svc-content', perm: PERMISSIONS.RESOURCE_READ, write: true, rate: { limit: 5, windowSec: 60 } },
  'admin.comment.list': { svc: 'svc-content', perm: PERMISSIONS.COMMENT_REVIEW },
  'admin.comment.review': { svc: 'svc-content', perm: PERMISSIONS.COMMENT_REVIEW, write: true },
  'admin.content.batch': { svc: 'svc-content', perm: PERMISSIONS.RESOURCE_REVIEW, write: true },
  'favorite.toggle': { svc: 'svc-content', perm: PERMISSIONS.RESOURCE_READ, write: true, rate: { limit: 30, windowSec: 60 } },
  'favorite.list': { svc: 'svc-content', perm: PERMISSIONS.RESOURCE_READ },
  'learning.report': { svc: 'svc-content', perm: PERMISSIONS.LEARNING_WRITE, write: true },

  // ── 实时教学模块
  'live.create': { svc: 'svc-live', perm: PERMISSIONS.LIVE_START, write: true, rate: { limit: 10, windowSec: 3600 } },
  'live.start': { svc: 'svc-live', perm: PERMISSIONS.LIVE_START, write: true },
  'live.end': { svc: 'svc-live', perm: PERMISSIONS.LIVE_START, write: true },
  'live.join': { svc: 'svc-live', perm: PERMISSIONS.LIVE_JOIN, rate: { limit: 60, windowSec: 60 } },
  'live.leave': { svc: 'svc-live', perm: PERMISSIONS.LIVE_JOIN, write: true },
  'live.list': { svc: 'svc-live', perm: PERMISSIONS.RESOURCE_READ },
  'live.detail': { svc: 'svc-live', perm: PERMISSIONS.RESOURCE_READ },
  'live.message.send': { svc: 'svc-live', perm: PERMISSIONS.LIVE_JOIN, write: true, rate: { limit: 30, windowSec: 60 } },
  'live.message.list': { svc: 'svc-live', perm: PERMISSIONS.LIVE_JOIN },
  'live.replay.review': { svc: 'svc-live', perm: PERMISSIONS.LIVE_REVIEW, write: true },
  'live.recording.callback': { svc: 'svc-live', perm: 'INTERNAL_ONLY', write: true },

  // ── 数据分析模块
  'analytics.track': { svc: 'svc-analytics', perm: OPEN, write: true, rate: { limit: 120, windowSec: 60 } },
  'analytics.child.overview': { svc: 'svc-analytics', perm: PERMISSIONS.RESOURCE_READ },
  'analytics.volunteer.overview': { svc: 'svc-analytics', perm: PERMISSIONS.FEEDBACK_READ },
  'analytics.school.overview': { svc: 'svc-analytics', perm: PERMISSIONS.STATS_READ },
  'analytics.platform.overview': { svc: 'svc-analytics', perm: PERMISSIONS.STATS_READ },

  // ── 平台管理
  'admin.audit.list': { svc: 'svc-admin', perm: PERMISSIONS.AUDIT_READ },
  'admin.daily.stats': { svc: 'svc-admin', perm: PERMISSIONS.STATS_READ },
  'admin.config.get': { svc: 'svc-admin', perm: PERMISSIONS.CONFIG_MANAGE },
  'admin.config.set': { svc: 'svc-admin', perm: PERMISSIONS.CONFIG_MANAGE, write: true },
  'admin.school.create': { svc: 'svc-admin', perm: PERMISSIONS.SCHOOL_MANAGE, write: true },
  'admin.report.export': { svc: 'svc-admin', perm: PERMISSIONS.STATS_READ, write: true, rate: { limit: 5, windowSec: 3600 } },
};

function lookup(action) {
  const route = ROUTES[action];
  if (!route) return null;
  return route;
}

module.exports = { ROUTES, lookup };
