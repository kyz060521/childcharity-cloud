// pages/admin/dashboard.js
// 数据看板：学院视角（审核通过率 / 直播次数 / 回放待审 / 学生数）+ 平台视角（总量与趋势）。
const api = require('../../utils/api');

Page({
  data: {
    scope: 'school',
    school: null,
    platform: null,
    trend: [],
    loading: true,
    isPlatformAdmin: false,
  },

  onLoad() {
    this.load();
  },

  async load() {
    this.setData({ loading: true });
    try {
      const me = await api.me().catch(() => null);
      const isPlatformAdmin = ((me && me.roles) || []).includes('platform_admin');
      const school = await api.schoolOverview().catch(() => null);
      const platform = isPlatformAdmin ? await api.platformOverview().catch(() => null) : null;
      this.setData({
        isPlatformAdmin,
        scope: isPlatformAdmin ? 'platform' : 'school',
        school: school
          ? {
              total: school.resources ? school.resources.total : 0,
              pending: school.resources ? school.resources.pending : 0,
              published: school.resources ? school.resources.published : 0,
              rejected: school.resources ? school.resources.rejected : 0,
              approvalRate: school.approvalRate || 0,
              liveCount: school.liveCount || 0,
              replayPending: school.replayPending || 0,
              childCount: school.childCount || 0,
            }
          : null,
        platform,
        trend: (platform && platform.trend) || [],
        loading: false,
      });
    } catch (e) {
      this.setData({ loading: false });
    }
  },

  switchScope(e) {
    this.setData({ scope: e.currentTarget.dataset.scope });
  },

  goReview() {
    wx.navigateTo({ url: '/pages/admin/review' });
  },

  /** 报表导出：CSV 落云存储，再换临时链接，复制到剪贴板可直接在电脑上打开 */
  async exportCsv(e) {
    const type = e.currentTarget.dataset.type;
    const nameMap = { resources: '课程明细', daily: '学习日报', audit: '操作审计' };
    wx.showLoading({ title: '生成报表', mask: true });
    try {
      const res = await api.exportReport(type);
      wx.hideLoading();
      const url = await api.tempFileUrl(res.fileID).catch(() => '');
      this.setData({ lastExport: { type, name: nameMap[type] || type, rows: res.rows, url } });
      wx.showModal({
        title: `${nameMap[type] || '报表'}已生成`,
        content: `${res.rows} 行，${Math.ceil((res.bytes || 0) / 1024)} KB。点「复制链接」可粘贴到浏览器或发到电脑下载。`,
        confirmText: '复制链接',
        success: (r) => {
          if (r.confirm && url) {
            wx.setClipboardData({ data: url });
          }
        },
      });
    } catch (e2) {
      wx.hideLoading();
    }
  },

  onPullDownRefresh() {
    this.load().then(() => wx.stopPullDownRefresh());
  },
});
