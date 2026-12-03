/**
 * 业务接口清单：一个 action 一个方法，页面里不再出现字符串路由，改接口只改这里。
 * 参数名与云函数校验层严格一致（shared/validate.js），避免前后端字段漂移。
 * 覆盖四大功能模块：用户管理 / 实时教学 / 资源管理 / 数据分析。
 */

const { call } = require('./request');

const api = {
  // ---------- 用户管理 ----------
  me: () => call('user.me'),
  updateProfile: (payload) => call('user.profile.update', payload, { write: true }),
  bindPhone: (phone) => call('user.bindPhone', { phone }, { write: true }),
  schoolList: () => call('school.list'),
  childList: (query = {}) => call('child.list', query),
  childDetail: (id) => call('child.detail', { id }),
  volunteerApply: (payload) => call('volunteer.apply', payload, { write: true }),
  volunteerMe: () => call('volunteer.me'),

  // ---------- 资源管理（课程/视频） ----------
  contentList: (query = {}) => call('content.list', query),
  contentDetail: (id) => call('content.detail', { id }),
  myContent: (query = {}) => call('content.my', query),
  /** payload: { title, summary, subjectTags[], coverFileID, videoFileID, durationSec, schoolId } */
  createContent: (payload) => call('content.create', payload, { write: true }),
  updateContent: (id, patch) => call('content.update', { id, ...patch }, { write: true }),
  submitContent: (id) => call('content.submit', { id }, { write: true }),
  offlineContent: (id, reason) => call('content.offline', { id, reason }, { write: true }),

  // ---------- 互动（targetType: course | live 等，见 constants.CONTENT_TYPES） ----------
  commentList: (targetType, targetId, query = {}) => call('comment.list', { targetType, targetId, ...query }),
  addComment: (targetType, targetId, content, extra = {}) =>
    call('comment.create', { targetType, targetId, content, ...extra }, { write: true }),
  toggleFavorite: (targetType, targetId) => call('favorite.toggle', { targetType, targetId }, { write: true }),
  favoriteList: (query = {}) => call('favorite.list', query),

  // ---------- 学习行为 ----------
  /** payload: { targetType, targetId, watchSeconds, category?, position? } */
  reportLearning: (payload) => call('learning.report', payload, { write: true }),

  // ---------- 实时教学 ----------
  liveList: (query = {}) => call('live.list', query),
  liveDetail: (id) => call('live.detail', { id }),
  /** payload: { title, courseId?, plannedAt? } */
  createLive: (payload) => call('live.create', payload, { write: true }),
  startLive: (id) => call('live.start', { id }, { write: true }),
  joinLive: (id) => call('live.join', { id }, { write: true }),
  endLive: (id, payload = {}) => call('live.end', { id, ...payload }, { write: true }),
  leaveLive: (id) => call('live.leave', { id }, { write: true }),
  sendLiveMessage: (id, content) => call('live.message.send', { id, content }, { write: true }),
  liveMessages: (id, after = 0) => call('live.message.list', { id, after }),

  // ---------- 数据分析 ----------
  track: (payload) => call('analytics.track', payload, { write: true }),
  childOverview: () => call('analytics.child.overview'),
  volunteerOverview: () => call('analytics.volunteer.overview'),
  schoolOverview: () => call('analytics.school.overview'),
  platformOverview: () => call('analytics.platform.overview'),
};

module.exports = api;
