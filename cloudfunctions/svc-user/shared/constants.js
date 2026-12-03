/**
 * 平台常量：集合名、角色、权限点、状态机。
 * 功能模块：用户管理 / 实时教学 / 资源管理 / 数据分析
 */

const COLLECTIONS = {
  USER: 'user', // 沿用原小程序集合名（原 register.js 用 user）
  USER_PROFILE: 'user2', // 沿用原集合名（头像/昵称）
  SCHOOL: 'schools', // 合作学校 / 学院
  CHILD: 'children', // 儿童档案（学校批量导入）
  VOLUNTEER: 'volunteers', // 志愿者申请与审核
  COURSE: 'courses', // 教学资源：视频课程
  LIVE: 'lives', // 直播（WebRTC 房间）
  LIVE_MESSAGE: 'liveMessages', // 直播文字互动
  COMMENT: 'comments', // 评论与回复
  FAVORITE: 'favorites',
  LEARNING: 'learningRecords', // 学习记录（数据分析来源）
  VIEW_EVENT: 'viewEvents', // 埋点
  AUDIT: 'auditLogs',
  DAILY_STAT: 'dailyStats', // 日聚合结果
  CONFIG: 'configs', // CDN 域名 / SFU 地址 / 开关
  RATE_LIMIT: 'rateLimits', // 限流计数
  IDEMPOTENCY: 'idempotencyKeys',
};

/** 平台三类核心用户（儿童、志愿者、学院管理员）+ 平台管理员 */
const ROLES = {
  CHILD: 'child',
  VOLUNTEER: 'volunteer',
  SCHOOL_ADMIN: 'school_admin',
  PLATFORM_ADMIN: 'platform_admin',
};

const PERMISSIONS = {
  RESOURCE_READ: 'resource.read',
  RESOURCE_WRITE: 'resource.write', // 志愿者创作自己的资源
  RESOURCE_SUBMIT: 'resource.submit',
  RESOURCE_REVIEW: 'resource.review', // 学院管理员审核本学院资源
  RESOURCE_OFFLINE: 'resource.offline',
  COMMENT_REVIEW: 'comment.review', // 评论审核（举报/待审队列）
  LIVE_START: 'live.start',
  LIVE_JOIN: 'live.join',
  LIVE_REVIEW: 'live.review',
  LEARNING_WRITE: 'learning.write',
  FEEDBACK_READ: 'feedback.read',
  USER_REVIEW: 'user.review', // 志愿者账号审核
  CHILD_MANAGE: 'child.manage', // 儿童档案建档 / 批量导入（学校维度）
  SCHOOL_MANAGE: 'school.manage', // 新建学校（平台级）
  ACCOUNT_CREATE: 'account.create',
  STATS_READ: 'stats.read',
  AUDIT_READ: 'audit.read',
  CONFIG_MANAGE: 'config.manage',
};

const ALL_PERMISSIONS = Object.values(PERMISSIONS);

/** 权限设计：儿童端仅资源访问；志愿者管理个人内容并查看反馈；管理员审核本学院内容 */
const ROLE_PERMISSIONS = {
  [ROLES.CHILD]: [
    PERMISSIONS.RESOURCE_READ,
    PERMISSIONS.LIVE_JOIN,
    PERMISSIONS.LEARNING_WRITE,
  ],
  [ROLES.VOLUNTEER]: [
    PERMISSIONS.RESOURCE_READ,
    PERMISSIONS.RESOURCE_WRITE,
    PERMISSIONS.RESOURCE_SUBMIT,
    PERMISSIONS.LIVE_START,
    PERMISSIONS.FEEDBACK_READ,
    PERMISSIONS.LEARNING_WRITE,
  ],
  [ROLES.SCHOOL_ADMIN]: [
    PERMISSIONS.RESOURCE_READ,
    PERMISSIONS.RESOURCE_REVIEW,
    PERMISSIONS.RESOURCE_OFFLINE,
    PERMISSIONS.COMMENT_REVIEW,
    PERMISSIONS.LIVE_REVIEW,
    PERMISSIONS.USER_REVIEW,
    PERMISSIONS.CHILD_MANAGE,
    PERMISSIONS.STATS_READ,
    PERMISSIONS.AUDIT_READ,
  ],
  [ROLES.PLATFORM_ADMIN]: ALL_PERMISSIONS,
};

/** 资源生命周期：创作-审核-存储-分发-下架 */
const RESOURCE_STATUS = {
  DRAFT: 'draft',
  PENDING: 'pending', // 待学院管理员审核
  PUBLISHED: 'published',
  REJECTED: 'rejected',
  OFFLINE: 'offline',
};

/** 直播状态：志愿者直播-儿童互动-管理员监控 + 回放审核 */
const LIVE_STATUS = {
  SCHEDULED: 'scheduled',
  LIVING: 'living',
  ENDED: 'ended',
  REPLAY_PENDING: 'replay_pending',
  REPLAY_ONLINE: 'replay_online',
  REPLAY_REJECTED: 'replay_rejected',
};

const USER_STATUS = {
  PENDING: 'pending', // 志愿者待审核
  ACTIVE: 'active',
  DISABLED: 'disabled',
};

/** 学科标签 */
const SUBJECTS = ['思想品德', '美育', '心理健康', '英语', '科学', '安全教育', '体育'];

const CONTENT_TYPES = {
  COURSE: 'course',
  LIVE: 'live',
};

module.exports = {
  ALL_PERMISSIONS,
  COLLECTIONS,
  CONTENT_TYPES,
  LIVE_STATUS,
  PERMISSIONS,
  RESOURCE_STATUS,
  ROLES,
  ROLE_PERMISSIONS,
  SUBJECTS,
  USER_STATUS,
};
