/**
 * 业务接口清单 + 响应适配层。
 * 页面只认「前端友好」的形状（list/total、扁平用户、id），
 * 后端返回的 items/_id/嵌套 user 在这里一次性归一，避免每个页面各写一遍兼容代码。
 */

const { call } = require('./request');

const asPage = (res) => ({
  list: (res && (res.items || res.list)) || [],
  total: (res && res.total) || 0,
  page: (res && res.page) || 1,
  pageSize: (res && res.pageSize) || 20,
  pages: (res && res.pages) || 0,
});

const withId = (item) => (item ? { ...item, _id: item._id || item.id } : item);

const api = {
  // ---------- 用户管理 ----------
  me: async () => {
    const res = await call('user.me');
    const u = (res && res.user) || {};
    return {
      userId: u.id || '',
      nickname: u.nickname || '',
      avatarUrl: u.avatarUrl || '',
      phone: u.phone || '',
      roles: (res && res.roles) || u.roles || [],
      permissions: (res && res.permissions) || [],
      schoolId: u.schoolId || null,
      grade: u.grade || null,
      status: u.status || '',
      needBind: !!(res && res.needBind),
      token: (res && res.token) || '',
    };
  },
  updateProfile: (payload) => call('user.profile.update', payload, { write: true }),
  bindPhone: (phone) => call('user.bindPhone', { phone }, { write: true }),
  schoolList: async () => {
    const res = await call('school.list');
    return ((res && (res.items || res.schools || res)) || []).map((s) => ({ ...s, _id: s._id || s.id }));
  },
  childList: async (query = {}) => asPage(await call('child.list', query)),
  childDetail: (id) => call('child.detail', { id }),
  volunteerApply: (payload) => call('volunteer.apply', payload, { write: true }),
  volunteerMe: async () => {
    const res = (await call('volunteer.me')) || {};
    const app = res.application || {};
    return {
      status: app.status || 'none',
      realName: app.realName || '',
      college: app.college || '',
      studentNo: app.studentNo || '',
      intro: app.intro || '',
      reviewNote: app.reviewNote || '',
      isVolunteer: !!res.isVolunteer,
    };
  },

  // ---------- 资源管理 ----------
  contentList: async (query = {}) => {
    const res = asPage(await call('content.list', query));
    return { ...res, list: res.list.map(withId) };
  },
  contentDetail: async (id) => withId(await call('content.detail', { id })),
  myContent: async (query = {}) => {
    const res = asPage(await call('content.my', query));
    return { ...res, list: res.list.map(withId) };
  },
  createContent: (payload) => call('content.create', payload, { write: true }),
  updateContent: (id, patch) => call('content.update', { id, ...patch }, { write: true }),
  submitContent: (id) => call('content.submit', { id }, { write: true }),
  reviewContent: (id, decision, reason) => call('content.review', { id, decision, reason }, { write: true }),
  offlineContent: (id, reason) => call('content.offline', { id, reason }, { write: true }),

  // ---------- 互动 ----------
  commentList: async (targetType, targetId, query = {}) => {
    const res = asPage(await call('comment.list', { targetType, targetId, ...query }));
    return {
      ...res,
      list: res.list.map((c) => ({
        ...c,
        _id: c._id || c.id,
        replies: (c.replies || []).map((r) => ({ ...r, _id: r._id || r.id })),
      })),
    };
  },
  addComment: (targetType, targetId, content, extra = {}) =>
    call('comment.create', { targetType, targetId, content, ...extra }, { write: true }),
  toggleFavorite: (targetType, targetId) => call('favorite.toggle', { targetType, targetId }, { write: true }),
  favoriteList: async (query = {}) => {
    const res = asPage(await call('favorite.list', query));
    return {
      ...res,
      list: res.list.map((f) => {
        const course = f.course || {};
        return {
          ...f,
          targetId: f.targetId,
          title: course.title || f.title || '课程已下架',
          coverFileID: course.coverFileID || '',
          _id: f._id || f.id,
        };
      }),
    };
  },

  // ---------- 学习行为 ----------
  reportLearning: (payload) => call('learning.report', payload, { write: true }),

  // ---------- 实时教学 ----------
  liveList: async (query = {}) => {
    const res = asPage(await call('live.list', query));
    return {
      ...res,
      list: res.list.map((l) => ({
        ...l,
        _id: l._id || l.id,
        anchorNickname: l.anchorName || l.anchorNickname || '志愿者老师',
      })),
    };
  },
  liveDetail: async (id) => {
    const res = await call('live.detail', { id });
    return { ...res, _id: res._id || res.id, anchorNickname: res.anchorName || res.anchorNickname };
  },
  createLive: (payload) => call('live.create', payload, { write: true }),
  startLive: async (id) => {
    const res = await call('live.start', { id }, { write: true });
    return { ...res, wsUrl: res.sfuUrl || res.wsUrl, sfuToken: res.publishToken || res.sfuToken };
  },
  joinLive: async (id) => {
    const res = await call('live.join', { id }, { write: true });
    return {
      roomId: res.roomId,
      status: res.status,
      wsUrl: res.sfuUrl || res.wsUrl || '',
      sfuToken: res.subscribeToken || res.sfuToken || '',
      rtcConfig: res.rtcConfig || {},
      playUrl: res.playUrl || '',
    };
  },
  endLive: (id, payload = {}) => call('live.end', { id, ...payload }, { write: true }),
  leaveLive: (id) => call('live.leave', { id }, { write: true }),
  sendLiveMessage: (id, content) => call('live.message.send', { id, content }, { write: true }),
  liveMessages: async (id, after = 0) => {
    const res = (await call('live.message.list', { id, after })) || {};
    const items = res.items || res.list || [];
    return {
      list: items.map((m, i) => ({
        _id: m.id || m._id,
        nickname: m.nickname,
        content: m.content,
        seq: m.seq || (after || 0) + i + 1,
      })),
    };
  },
  reviewReplay: (id, decision, reason) => call('live.replay.review', { id, decision, reason }, { write: true }),

  // ---------- 数据分析 ----------
  track: (payload) => call('analytics.track', payload, { write: true }),
  childOverview: () => call('analytics.child.overview'),
  volunteerOverview: () => call('analytics.volunteer.overview'),
  schoolOverview: () => call('analytics.school.overview'),
  platformOverview: () => call('analytics.platform.overview'),

  // ---------- 管理端 ----------
  adminCommentList: async (query = {}) => {
    const res = asPage(await call('admin.comment.list', query));
    return { ...res, list: res.list.map(withId) };
  },
  reviewComment: (id, decision, reason) => call('admin.comment.review', { id, decision, reason }, { write: true }),
  reportComment: (commentId, reason) => call('comment.report', { commentId, reason }, { write: true }),
  batchContent: (op, ids, extra = {}) => call('admin.content.batch', { op, ids, ...extra }, { write: true }),
  exportReport: (type, extra = {}) => call('admin.report.export', { type, ...extra }, { write: true }),
  /** 把云存储 fileID 换成可下载的临时链接（CSV 可直接在微信里预览/转发） */
  tempFileUrl: (fileID) =>
    new Promise((resolve, reject) => {
      wx.cloud.getTempFileURL({
        fileList: [fileID],
        success: (res) => {
          const item = (res.fileList || [])[0] || {};
          resolve(item.tempFileURL || '');
        },
        fail: reject,
      });
    }),
  volunteerPending: async (query = {}) => {
    const res = asPage(await call('admin.volunteer.list', query));
    return { ...res, list: res.list.map(withId) };
  },
  reviewVolunteer: (id, decision, note) => call('admin.volunteer.review', { id, decision, note }, { write: true }),
  createAccount: (payload) => call('admin.account.create', payload, { write: true }),
  userList: async (query = {}) => {
    const res = asPage(await call('admin.user.list', query));
    return { ...res, list: res.list.map(withId) };
  },
  auditList: async (query = {}) => {
    const res = asPage(await call('admin.audit.list', query));
    return { ...res, list: res.list.map(withId) };
  },
  dailyStats: (day) => call('admin.daily.stats', { day }),
  getConfig: (key) => call('admin.config.get', { key }),
  setConfig: (key, value) => call('admin.config.set', { key, value }, { write: true }),
  createSchool: (payload) => call('admin.school.create', payload, { write: true }),
};

module.exports = api;
