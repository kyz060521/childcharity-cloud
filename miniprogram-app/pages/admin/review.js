// pages/admin/review.js
// 审核中心：课程 / 志愿者 / 回放 / 评论 四个队列 + 课程批量审核。
// 学院管理员只处理本学院内容（服务端 requireSameSchool / 评论按目标资源反查学院）。
const api = require('../../utils/api');

const TABS = [
  { key: 'course', label: '课程' },
  { key: 'volunteer', label: '志愿者' },
  { key: 'replay', label: '回放' },
  { key: 'comment', label: '评论' },
];

Page({
  data: {
    tabs: TABS,
    tab: 'course',
    courses: [],
    volunteers: [],
    replays: [],
    comments: [],
    selectedIds: [],
    selectedCount: 0,
    loading: true,
    showReject: false,
    rejectTarget: null,
    rejectReason: '',
    rejectTitle: '填写驳回原因',
  },

  onLoad() {
    this.load('course');
  },

  switchTab(e) {
    const tab = e.currentTarget.dataset.tab;
    this.setData({ tab, selectedIds: [], selectedCount: 0 });
    this.load(tab);
  },

  async load(tab = this.data.tab) {
    this.setData({ loading: true });
    try {
      if (tab === 'course') {
        const res = await api.contentList({ status: 'pending', page: 1, pageSize: 20 });
        this.setData({
          courses: res.list.map((c) => ({
            id: c.id,
            title: c.title,
            summary: c.summary,
            tags: c.subjectTags || [],
            author: c.ownerNickname || '志愿者',
            durationMin: Math.round((c.durationSec || 0) / 60),
            createdAt: c.createdAt,
            checked: false,
          })),
          loading: false,
        });
      } else if (tab === 'volunteer') {
        const res = await api.volunteerPending({ page: 1, pageSize: 20 });
        this.setData({ volunteers: res.list, loading: false });
      } else if (tab === 'replay') {
        const res = await api.liveList({ status: 'replay_pending', page: 1, pageSize: 20 });
        this.setData({
          replays: res.list.map((l) => ({
            id: l.id,
            title: l.title,
            anchor: l.anchorNickname,
            durationMin: Math.round((l.durationSec || 0) / 60),
            createdAt: l.endedAt || l.startedAt,
          })),
          loading: false,
        });
      } else {
        const res = await api.adminCommentList({ status: 'pending', page: 1, pageSize: 20 });
        this.setData({
          comments: res.list.map((c) => ({
            id: c.id,
            nickname: c.nickname || '匿名',
            content: c.content,
            targetTitle: c.targetTitle,
            reportCount: c.reportCount || 0,
            reason: c.lastReportReason || '',
            createdAt: c.createdAt,
          })),
          loading: false,
        });
      }
    } catch (e) {
      this.setData({ loading: false });
    }
  },

  /** 课程多选：点卡片切换勾选，供批量通过/驳回使用 */
  toggleSelect(e) {
    const id = e.currentTarget.dataset.id;
    const courses = this.data.courses.map((c) => (c.id === id ? { ...c, checked: !c.checked } : c));
    const selectedIds = courses.filter((c) => c.checked).map((c) => c.id);
    this.setData({ courses, selectedIds, selectedCount: selectedIds.length });
  },

  selectAll() {
    const all = this.data.selectedCount !== this.data.courses.length;
    const courses = this.data.courses.map((c) => ({ ...c, checked: all }));
    const selectedIds = all ? courses.map((c) => c.id) : [];
    this.setData({ courses, selectedIds, selectedCount: selectedIds.length });
  },

  async runBatch(decision, reason) {
    const ids = this.data.selectedIds;
    if (!ids.length) return;
    if (decision === 'reject' && !reason) return;
    wx.showLoading({ title: `批量处理 ${ids.length} 条`, mask: true });
    try {
      const res = await api.batchContent('review', ids, { decision, reason });
      wx.hideLoading();
      const failText = res.failed && res.failed.length ? `，失败 ${res.failed.length} 条` : '';
      wx.showToast({ title: `成功 ${res.success} 条${failText}`, icon: 'none' });
      this.setData({ selectedIds: [], selectedCount: 0 });
      this.load('course');
    } catch (e) {
      wx.hideLoading();
    }
  },

  batchApprove() {
    this.runBatch('approve');
  },

  batchReject() {
    if (!this.data.selectedIds.length) return;
    this.setData({ showReject: true, rejectTarget: { type: 'batch' }, rejectReason: '', rejectTitle: '批量驳回原因（必填，会同步给每位志愿者）' });
  },

  approve(e) {
    const { id, type } = e.currentTarget.dataset;
    this.decide(type, id, 'approve');
  },

  reject(e) {
    const { id, type } = e.currentTarget.dataset;
    const rejectTitle = type === 'comment' ? '隐藏原因（可选，仅内部记录）' : '填写驳回原因';
    this.setData({ showReject: true, rejectTarget: { id, type }, rejectReason: '', rejectTitle });
  },

  onRejectInput(e) {
    this.setData({ rejectReason: e.detail.value });
  },

  cancelReject() {
    this.setData({ showReject: false, rejectTarget: null, rejectReason: '' });
  },

  confirmReject() {
    const reason = (this.data.rejectReason || '').trim();
    const { id, type } = this.data.rejectTarget || {};
    // 评论隐藏允许不填原因；课程/志愿者/回放/批量驳回必须填
    if (type !== 'comment' && reason.length < 2) return wx.showToast({ title: '请填写驳回原因', icon: 'none' });
    this.setData({ showReject: false, rejectTarget: null, rejectReason: '' });
    if (type === 'batch') this.runBatch('reject', reason);
    else this.decide(type, id, type === 'comment' ? 'hide' : 'reject', reason);
  },

  async decide(type, id, decision, reason) {
    wx.showLoading({ title: '提交中', mask: true });
    try {
      if (type === 'course') await api.reviewContent(id, decision, reason);
      else if (type === 'volunteer') await api.reviewVolunteer(id, decision, reason);
      else if (type === 'comment') await api.reviewComment(id, decision, reason);
      else await api.reviewReplay(id, decision, reason);
      wx.hideLoading();
      const done = decision === 'approve' ? '已通过' : type === 'comment' ? '已隐藏' : '已驳回';
      wx.showToast({ title: done, icon: 'success' });
      this.load();
    } catch (e) {
      wx.hideLoading();
    }
  },

  goDashboard() {
    wx.navigateTo({ url: '/pages/admin/dashboard' });
  },
});
